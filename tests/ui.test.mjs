import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, 'tests', '.tmp');
const HARNESS_URL = pathToFileURL(path.join(ROOT, 'tests', 'harness.html')).href;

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

async function freshPage() {
  page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (error) => pageErrors.push(String(error && error.stack || error)));
  await page.goto(HARNESS_URL);
  await page.waitForFunction(() => !!(window.__h && window.__mock));
}

async function resetHarness() {
  await page.evaluate(() => {
    const m = window.__mock, h = window.__h;
    h.closeMenu();
    m.stopLoop();
    m.resetScene();
    m.setMe(m.makeMe());
    m.account = m.makeAccount();
    try { localStorage.clear(); } catch (e) {}
    const d = h._test.defaultSettings();
    h.settings.aim = JSON.parse(JSON.stringify(d.aim));
    h.settings.visuals = JSON.parse(JSON.stringify(d.visuals));
    h.settings.skins = JSON.parse(JSON.stringify(d.skins));
    h.settings.unlockNative = false;
    h._test.setTab('aim');
    m.startLoop();
  });
}

async function openMenu() {
  await page.waitForFunction(() => window.__h.state.latest.controls !== null);
  await page.keyboard.press('Insert');
  await page.waitForFunction(() => window.__h.state.menuOpen === true && window.__h.state.menuLockedControls === true);
}

async function ui(act, arg) {
  return page.evaluate(({ act, arg }) => {
    const root = window.__h.getUiRoot();
    if (!root) throw new Error('UI not built');
    if (act === 'click') {
      const el = root.querySelector(arg);
      if (!el) throw new Error('Missing UI element: ' + arg);
      el.click();
      return true;
    }
    if (act === 'range') {
      const el = root.querySelector(arg.sel);
      if (!el) throw new Error('Missing range: ' + arg.sel);
      el.value = String(arg.value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    }
    if (act === 'check') {
      const sel = typeof arg === 'string' ? arg : arg.sel;
      const el = root.querySelector(sel);
      if (!el) throw new Error('Missing checkbox: ' + sel);
      el.checked = true;
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    if (act === 'tab') {
      const tabs = [...root.querySelectorAll('.tabs button')];
      const tab = tabs.find((b) => b.textContent.trim() === arg);
      if (!tab) throw new Error('Missing tab: ' + arg);
      tab.click();
      return true;
    }
    return null;
  }, { act, arg });
}

async function snapshot() {
  return page.evaluate(() => {
    const h = window.__h, m = window.__mock, root = h.getUiRoot();
    return {
      menuOpen: h.state.menuOpen,
      lastError: h.state.lastError,
      aim: JSON.parse(JSON.stringify(h.settings.aim)),
      visuals: JSON.parse(JSON.stringify(h.settings.visuals)),
      skins: JSON.parse(JSON.stringify(h.settings.skins)),
      unlockNative: h.settings.unlockNative,
      storage: (() => { try { return localStorage.getItem('kro_setngss_uiLayout'); } catch (e) { return null; } })(),
      account: { virtual: h.getNativeUnlockState(), has2: m.account ? m.account.hasSkin(2) : null },
      dom: (root && root.host.isConnected) ? {
        title: root.querySelector('h1')?.textContent,
        tabs: [...root.querySelectorAll('.tabs button')].map((b) => b.textContent),
        selectedTab: root.querySelector('.tabs button[aria-selected=true]')?.textContent,
        rows: root.querySelectorAll('.row').length,
        slots: root.querySelectorAll('.slot').length,
        items: root.querySelectorAll('.item').length,
        resetLabel: root.querySelector('.link.reset')?.textContent,
        dialogOpen: root.querySelector('dialog')?.open === true,
        status: root.querySelector('[role=status]')?.textContent,
        hostConnected: root.host.isConnected
      } : null
    };
  });
}

before(async () => {
  fs.mkdirSync(TMP, { recursive: true });
  ({ chromium } = await import('playwright-core'));
  browser = await chromium.launch({
    executablePath: findBrowser(),
    headless: true,
    args: ['--mute-audio', '--disable-blink-features=AutomationControlled']
  });
  await freshPage();
});

after(async () => {
  assert.deepEqual(pageErrors, [], 'UI harness raised page errors: ' + pageErrors.join('\n'));
  await browser.close();
});

beforeEach(async () => {
  await resetHarness();
});

test('Insert opens the settings dialog inside a closed shadow root and Escape closes it', async () => {
  const before = await snapshot();
  assert.equal(before.menuOpen, false);
  assert.equal(before.dom, null);
  const lightBefore = await page.evaluate(() => document.body.children.length);

  await openMenu();
  const opened = await snapshot();
  assert.equal(opened.menuOpen, true);
  assert.equal(opened.lastError, '');
  assert.equal(opened.dom.title, 'Settings');
  assert.deepEqual(opened.dom.tabs, ['Aim', 'Visuals', 'Appearance', 'System']);
  assert.equal(opened.dom.dialogOpen, true);
  assert.equal(opened.dom.hostConnected, true);

  const shadowInfo = await page.evaluate(() => {
    const root = window.__h.getUiRoot();
    const host = root.host;
    return {
      shadowRootFromPage: host.shadowRoot,
      textFromPage: host.textContent,
      keysReset: window.__mock.state.keysReset,
      controlEnabled: window.__mock.controls.enabled
    };
  });
  assert.equal(shadowInfo.shadowRootFromPage, null, 'shadow root must be closed');
  assert.equal(shadowInfo.textFromPage, '');
  assert.ok(shadowInfo.keysReset >= 1, 'game keys reset on open');
  assert.equal(shadowInfo.controlEnabled, false, 'controls disabled while menu is open');

  await page.evaluate(() => {
    window.__keyLog = [];
    window.addEventListener('keydown', (e) => window.__keyLog.push(e.code), false);
  });
  await page.keyboard.press('KeyW');
  assert.deepEqual(await page.evaluate(() => window.__keyLog.slice()), [], 'W must not reach game listeners while menu is open');

  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__h.state.menuOpen === false);
  const closed = await snapshot();
  assert.equal(closed.menuOpen, false);
  assert.equal(closed.dom, null);
  assert.equal(await page.evaluate(() => document.body.children.length), lightBefore, 'no host element left in the document');

  await page.keyboard.press('KeyW');
  assert.deepEqual(await page.evaluate(() => window.__keyLog.slice()), ['KeyW'], 'game keys flow again after closing');
});

test('aim tab edits tracking, aim point and behaviour switches', async () => {
  await openMenu();
  let s = await snapshot();
  assert.equal(s.dom.selectedTab, 'Aim');
  assert.equal(s.dom.resetLabel, 'Reset aim');

  // Sliders
  await page.evaluate(() => {
    const root = window.__h.getUiRoot();
    const rows = [...root.querySelectorAll('.row')];
    const row = rows.find((r) => r.textContent.indexOf('Field of view') !== -1);
    const input = row.querySelector('input[type=range]');
    input.value = '9';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  s = await snapshot();
  assert.equal(s.aim.fov, 9);

  // Toggle the first checkbox (Enable aim assist).
  await ui('check', '.row input[type=checkbox]');
  s = await snapshot();
  assert.equal(s.aim.enabled, true);

  // Aim point choice group.
  await page.evaluate(() => {
    const root = window.__h.getUiRoot();
    const radio = [...root.querySelectorAll('.choice input')].find((r) => r.parentElement.textContent === 'Head');
    radio.checked = true;
    radio.dispatchEvent(new Event('change', { bubbles: true }));
  });
  s = await snapshot();
  assert.equal(s.aim.point, 'head');
});

test('visuals tab switches marker style and toggles filters', async () => {
  await openMenu();
  await ui('tab', 'Visuals');
  let s = await snapshot();
  assert.equal(s.dom.selectedTab, 'Visuals');
  assert.equal(s.dom.resetLabel, 'Reset visuals');

  await page.evaluate(() => {
    const root = window.__h.getUiRoot();
    const radios = [...root.querySelectorAll('.choice input')];
    const boxes = radios.find((r) => r.parentElement.textContent === 'Boxes');
    boxes.checked = true;
    boxes.dispatchEvent(new Event('change', { bubbles: true }));
  });
  s = await snapshot();
  assert.equal(s.visuals.mode, 'boxes');

  const before = s.visuals.walls;
  await ui('check', '.row input[type=checkbox]');
  s = await snapshot();
  assert.equal(s.visuals.walls, !before);

  await ui('click', '.link.reset');
  s = await snapshot();
  assert.equal(s.visuals.mode, 'dots');
  assert.match(s.dom.status, /Visuals reset\./);
});

test('appearance tab browses, searches and edits skin slots', async () => {
  await openMenu();
  await ui('tab', 'Appearance');
  let s = await snapshot();
  assert.equal(s.dom.selectedTab, 'Appearance');
  assert.equal(s.dom.slots, 14, '14 skin slots offered');
  assert.equal(s.dom.items, 11, 'primary lists every gun skin, not only the current weapon');

  // A real click on the first skin selects it (and the list does not rebuild under the pointer).
  const firstBox = await page.evaluate(() => {
    const b = window.__h.getUiRoot().querySelector('.item');
    const r = b.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, idx: b.getAttribute('data-item') };
  });
  await page.mouse.move(firstBox.x, firstBox.y);
  await page.mouse.down();
  await page.waitForTimeout(90);
  await page.mouse.up();
  await page.waitForTimeout(80);
  s = await snapshot();
  assert.equal(String(s.skins.primary), firstBox.idx, 'clicking a skin selects it');

  await page.evaluate(() => {
    const root = window.__h.getUiRoot();
    const btn = [...root.querySelectorAll('.slot')].find((b) => b.textContent === 'Hat');
    btn.click();
  });
  await page.waitForTimeout(80);
  s = await snapshot();
  assert.equal(s.dom.items, 6, 'hat slot shows its items');

  await page.evaluate(() => {
    const root = window.__h.getUiRoot();
    const input = root.querySelector('.skin-tools input[type=search]');
    input.value = 'top';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(80);
  s = await snapshot();
  assert.equal(s.dom.items, 1, 'search filters the grid');
});

test('system tab toggles the native item-menu unlock and resets', async () => {
  await openMenu();
  await ui('tab', 'System');
  let s = await snapshot();
  assert.equal(s.dom.selectedTab, 'System');
  assert.equal(s.unlockNative, false);
  await ui('check', '.row input[type=checkbox]');
  s = await snapshot();
  assert.equal(s.unlockNative, true);
  assert.equal(s.account.virtual.applied, true);

  await ui('click', '.link.reset');
  s = await snapshot();
  assert.equal(s.unlockNative, false);
  assert.equal(s.account.virtual.applied, false);
});

test('editing a setting survives a reload', async () => {
  await openMenu();
  await page.evaluate(() => {
    const root = window.__h.getUiRoot();
    const rows = [...root.querySelectorAll('.row')];
    const row = rows.find((r) => r.textContent.indexOf('Field of view') !== -1);
    const input = row.querySelector('input[type=range]');
    input.value = '10';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(120);
  await page.keyboard.press('Insert');
  await page.waitForFunction(() => window.__h.state.menuOpen === false);

  await page.reload();
  await page.waitForFunction(() => !!(window.__h && window.__mock));
  const restored = await page.evaluate(() => JSON.parse(JSON.stringify(window.__h.settings)));
  assert.equal(restored.aim.fov, 10, 'field of view persisted');
});

test('capture reference screenshots of each tab', async () => {
  await openMenu();
  for (const name of ['Aim', 'Visuals', 'Appearance', 'System']) {
    await ui('tab', name);
    await page.waitForTimeout(120);
    await page.screenshot({ path: path.join(TMP, 'ui-tab-' + name + '.png') });
  }
  for (const name of ['ui-tab-Aim.png', 'ui-tab-Visuals.png', 'ui-tab-Appearance.png', 'ui-tab-System.png']) {
    assert.ok(fs.statSync(path.join(TMP, name)).size > 8000, name + ' looks populated');
  }
});
