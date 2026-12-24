import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, 'tests', '.tmp');
const DEV_SCRIPT = path.join(ROOT, 'dist', 'qrunker.dev.user.js');
const PROD_SCRIPT = path.join(ROOT, 'dist', 'qrunker.user.js');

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

async function openLive(name, scriptPath) {
  const script = fs.readFileSync(scriptPath, 'utf8');
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36 Edg/136.0.0.0',
    viewport: { width: 1280, height: 720 }
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error && error.stack || error)));
  await page.addInitScript({ content: script });
  await page.goto('https://krunker.io/?sandbox', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => document.body.innerText.includes('CLICK TO PLAY'), null, { timeout: 45000 });
  return { context, page, errors, name };
}

before(async () => {
  fs.mkdirSync(TMP, { recursive: true });
  assert.ok(fs.existsSync(PROD_SCRIPT), 'run npm run build first');
  assert.ok(fs.existsSync(DEV_SCRIPT), 'run npm run build:dev first');
  ({ chromium } = await import('playwright-core'));
  browser = await chromium.launch({
    executablePath: findBrowser(),
    headless: true,
    args: [
      '--mute-audio', '--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--disable-blink-features=AutomationControlled', '--autoplay-policy=no-user-gesture-required'
    ]
  });
});

after(async () => {
  await browser.close();
});

test('dev build: menu, local skins, markers and aim hook work in a live sandbox match', { timeout: 150000 }, async () => {
  const t = await openLive('dev', DEV_SCRIPT);
  const { page, errors } = t;

  const boot = await page.evaluate(() => ({
    dev: !!window.__qrDev,
    loadError: window.__qrLoadError || null,
    lastError: window.__qrDev ? window.__qrDev.state.lastError : null,
    indexInDom: [...document.querySelectorAll('script[src]')].some((s) => s.src.includes('/static/index-'))
  }));
  assert.equal(boot.dev, true);
  assert.equal(boot.loadError, null);
  assert.equal(boot.indexInDom, false);
  await page.waitForFunction(() => {
    const g = window.__qrDev && window.__qrDev.state.latest.game;
    return !!(g && g.store && g.store.skins && g.store.skins.length > 1000);
  }, null, { timeout: 30000 });

  // Open the panel with the real hotkey and pick a local weapon skin + hat through the UI.
  await page.keyboard.press('Insert');
  await page.waitForFunction(() => window.__qrDev.state.menuOpen === true);
  const hostInfo = await page.evaluate(() => {
    const root = window.__qrDev.getUiRoot();
    return {
      closed: root.host.shadowRoot === null,
      lightChildren: root.host.childNodes.length,
      connected: root.host.isConnected
    };
  });
  assert.equal(hostInfo.closed, true);
  assert.equal(hostInfo.lightChildren, 0);
  assert.equal(hostInfo.connected, true);

  const picked = await page.evaluate(() => {
    const h = window.__qrDev;
    const root = h.getUiRoot();
    const click = (sel) => {
      const el = root.querySelector(sel);
      if (!el) throw new Error('missing ' + sel);
      el.click();
    };
    click('[data-tab="appearance"]');
    const primaryCard = root.querySelector('.item');
    const primaryIndex = parseInt(primaryCard.getAttribute('data-item'), 10);
    const primaryName = primaryCard.title;
    primaryCard.click();
    click('[data-slot="hat"]');
    const hatCard = root.querySelector('.item');
    const hatIndex = parseInt(hatCard.getAttribute('data-item'), 10);
    const hatName = hatCard.title;
    hatCard.click();
    return { primaryIndex, primaryName, hatIndex, hatName, primary: h.settings.skins.primary, hat: h.settings.skins.hat };
  });
  assert.ok(Number.isInteger(picked.primaryIndex) && picked.primaryIndex >= 0);
  assert.ok(Number.isInteger(picked.hatIndex) && picked.hatIndex >= 0);
  assert.equal(picked.primary, picked.primaryIndex);
  assert.equal(picked.hat, picked.hatIndex);

  await page.keyboard.press('Insert');
  await page.waitForFunction(() => window.__qrDev.state.menuOpen === false);
  const removed = await page.evaluate(() => ({
    connected: window.__qrDev.getUiRoot().host.isConnected,
    tagged: [...document.documentElement.children].some((el) => el.style && el.style.zIndex === '2147483000')
  }));
  assert.equal(removed.connected, false);
  assert.equal(removed.tagged, false);

  // Start the sandbox match by clicking the canvas (trusted pointer input).
  await page.mouse.move(640, 300);
  await page.mouse.click(640, 300);
  await page.waitForFunction(() => {
    const h = window.__qrDev;
    const me = h.state.latest.me;
    return !!(me && me.active && h.state.latest.game && h.state.latest.controls && h.state.latest.game.gameState !== undefined);
  }, null, { timeout: 15000 });
  await page.waitForFunction(({ primary, hat }) => {
    const me = window.__qrDev.state.latest.me;
    return me && me.active && me.skins && me.skins[0] === primary && me.hatIndex === hat;
  }, { primary: picked.primaryIndex, hat: picked.hatIndex }, { timeout: 8000 });

  const applied = await page.evaluate(() => {
    const h = window.__qrDev;
    const me = h.state.latest.me;
    return {
      skins: me.skins.slice(),
      hatIndex: me.hatIndex,
      active: me.active,
      health: me.health,
      lastError: h.state.lastError,
      pointerLocked: !!document.pointerLockElement
    };
  });
  assert.deepEqual(applied.skins.slice(0, 2), [picked.primaryIndex, -1]);
  assert.equal(applied.hatIndex, picked.hatIndex);
  assert.equal(applied.active, true);
  assert.equal(applied.lastError, '');

  // Spawn two sandbox bots and place one directly ahead so the marker pass has a target.
  await page.evaluate(() => {
    const g = window.__qrDev.state.latest.game;
    for (let i = 0; i < 2; i++) g.bots.add(null, true, false, { name: 'Bot', dmgMlt: 0.01 });
  });
  await page.waitForFunction(() => {
    const g = window.__qrDev.state.latest.game;
    return g.players.list.some((p) => p.isBot && p.active);
  }, null, { timeout: 8000 });
  await page.evaluate(() => {
    const h = window.__qrDev;
    const g = h.state.latest.game, me = h.state.latest.me, c = h.state.latest.controls;
    const bot = g.players.list.find((p) => p.isBot && p.active);
    const yaw = c.object.rotation.y;
    bot.x = me.x - Math.sin(yaw) * 26;
    bot.z = me.z - Math.cos(yaw) * 26;
    bot.y = me.y;
    h.setSetting('visuals.mode', 'off');
  });
  await page.waitForTimeout(220);
  const amberOff = await page.evaluate(() => {
    const cv = window.__qrDev._test.getOverlay().canvas;
    const data = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
      const amber = r > 190 && g > 110 && b < 175 && r - b > 35 && g - b > 12;
      const cool = b - r > 20 && g - r > 8 && b > 120;
      if (a > 100 && (amber || cool)) count++;
    }
    return count;
  });
  await page.evaluate(() => {
    const h = window.__qrDev;
    h.setSetting('visuals.mode', 'boxes');
    h.setSetting('visuals.walls', true);
    h.setSetting('visuals.opacity', 0.9);
    h.setSetting('visuals.distance', true);
  });
  await page.waitForTimeout(260);
  const amberOn = await page.evaluate(() => {
    const cv = window.__qrDev._test.getOverlay().canvas;
    const data = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
      const amber = r > 190 && g > 110 && b < 175 && r - b > 35 && g - b > 12;
      const cool = b - r > 20 && g - r > 8 && b > 120;
      if (a > 100 && (amber || cool)) count++;
    }
    return count;
  });
  assert.ok(amberOn > amberOff + 20, 'box markers add coloured pixels over the overlay (off=' + amberOff + ', on=' + amberOn + ')');
  await page.screenshot({ path: path.join(TMP, 'live-markers.png') });

  // Drive the real local input wrapper with a transient dummy target and confirm the view converges.
  const aim = await page.evaluate(() => {
    const h = window.__qrDev;
    const st = h.state;
    const g = st.latest.game, me = st.latest.me, c = st.latest.controls;
    const inputName = h.inputMethod || 'procInputs';
    const origList = g.players.list;
    const origAim = JSON.parse(JSON.stringify(h.settings.aim));
    const yaw0 = c.object.rotation.y, pitch0 = c.pchObjc.rotation.x;
    const tx = me.x - Math.sin(yaw0) * 30;
    const tz = me.z - Math.cos(yaw0) * 30;
    const ty = me.y;
    const fake = {
      isYou: false, isBot: false, active: true, health: 100, maxHealth: 100, x: tx, y: ty, z: tz,
      height: 11, crouchVal: 0, team: me.team, velocity: { x: 0, z: 0 }
    };
    g.players.list = [me, fake];
    Object.assign(h.settings.aim, {
      enabled: true, fov: 12, smoothing: 2, reaction: 0, point: 'chest', visibleOnly: false,
      teamCheck: false, bots: true, humanize: false, recoil: false
    });
    c.object.rotation.y = yaw0 + 0.06;
    c.pchObjc.rotation.x = pitch0;
    c.xDr = c.object.rotation.y % (Math.PI * 2);
    c.yDr = c.pchObjc.rotation.x % (Math.PI * 2);
    const eyeY = me.y + me.height - 1.5;
    const wantYaw = Math.atan2(me.x - tx, me.z - tz);
    const wantPitch = Math.asin((ty + 11 * 0.6 - eyeY) / Math.hypot(tx - me.x, ty + 11 * 0.6 - eyeY, tz - me.z));
    const error = () => Math.hypot(
      Math.atan2(Math.sin(wantYaw - c.object.rotation.y), Math.cos(wantYaw - c.object.rotation.y)),
      wantPitch - c.pchObjc.rotation.x
    );
    const before = error();
    let last = null;
    const packets = new Set();
    for (let i = 0; i < 45; i++) {
      const pkt = [i + 1, 16, Math.round(c.yDr * 1000), Math.round(c.xDr * 1000), -1, 0, 1, 0, 0, 0, 0, 0, 0, 0];
      me[inputName](pkt, g, false, false);
      c.object.rotation.y = c.xDr;
      c.pchObjc.rotation.x = c.yDr;
      packets.add(pkt[3]);
      last = { yaw: c.object.rotation.y, pitch: c.pchObjc.rotation.x, yawPacket: pkt[3], pitchPacket: pkt[2], xDr: c.xDr };
    }
    const after = error();
    g.players.list = origList;
    Object.assign(h.settings.aim, origAim);
    return { before, after, last, packetCount: packets.size, lastError: st.lastError };
  });
  assert.equal(aim.lastError, '');
  assert.ok(aim.before > 0.08, 'test starts off target: ' + aim.before);
  assert.ok(aim.after < aim.before * 0.25, 'aim converges: ' + aim.before + ' -> ' + aim.after);
  assert.ok(aim.after < 0.004, 'aim settles close to the target');
  assert.ok(aim.packetCount >= 2, 'multiple input packets were rewritten');
  assert.equal(aim.last.pitchPacket, Math.round(aim.last.pitch * 1000));
  assert.equal(aim.last.yawPacket, Math.round(aim.last.xDr * 1000));

  const finalState = await page.evaluate(() => ({
    lastError: window.__qrDev.state.lastError,
    menuOpen: window.__qrDev.state.menuOpen,
    selected: JSON.parse(JSON.stringify(window.__qrDev.settings.skins))
  }));
  assert.equal(finalState.lastError, '');
  assert.equal(finalState.menuOpen, false);
  assert.equal(finalState.selected.primary, picked.primaryIndex);
  assert.equal(finalState.selected.hat, picked.hatIndex);
  assert.deepEqual(errors, [], 'live page raised errors: ' + errors.join('\n'));
  await t.context.close();
});

test('production build boots without the dev handle and opens only while Insert is active', { timeout: 120000 }, async () => {
  const t = await openLive('prod', PROD_SCRIPT);
  const { page, errors } = t;
  const boot = await page.evaluate(() => ({
    hasDev: typeof window.__qrDev !== 'undefined',
    loadError: typeof window.__qrLoadError !== 'undefined' ? window.__qrLoadError : null,
    indexInDom: [...document.querySelectorAll('script[src]')].some((s) => s.src.includes('/static/index-')),
    overlayHostPresent: [...document.documentElement.children].some((el) => el.style && el.style.zIndex === '2147483000')
  }));
  assert.equal(boot.hasDev, false);
  assert.equal(boot.loadError, null);
  assert.equal(boot.indexInDom, false);
  assert.equal(boot.overlayHostPresent, false);

  await page.keyboard.press('Insert');
  await page.waitForFunction(() => {
    const els = [...document.documentElement.children];
    const host = els.find((el) => el.style && el.style.zIndex === '2147483000');
    return !!(host && host.isConnected && host.shadowRoot === null);
  }, null, { timeout: 4000 });
  const open = await page.evaluate(() => {
    const host = [...document.documentElement.children].find((el) => el.style && el.style.zIndex === '2147483000');
    return { lightChildren: host.childNodes.length, closed: host.shadowRoot === null, id: host.id, cls: host.className, tag: host.tagName };
  });
  assert.equal(open.lightChildren, 0);
  assert.equal(open.closed, true);
  assert.equal(open.id, '');
  assert.equal(open.cls, '');
  assert.equal(open.tag, 'DIV');
  await page.screenshot({ path: path.join(TMP, 'live-prod-menu.png') });

  await page.keyboard.press('Escape');
  await page.waitForFunction(() => ![...document.documentElement.children].some((el) => el.style && el.style.zIndex === '2147483000'), null, { timeout: 4000 });
  const closed = await page.evaluate(() => ({
    hasDev: typeof window.__qrDev !== 'undefined',
    text: document.body.innerText.slice(0, 120)
  }));
  assert.equal(closed.hasDev, false);
  assert.deepEqual(errors, [], 'live production page raised errors: ' + errors.join('\n'));
  await t.context.close();
});
