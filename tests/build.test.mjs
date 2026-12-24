import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  ROOT,
  VENDOR_FILE,
  readText,
  stripSabotage,
  patchClient
} from '../scripts/build.mjs';

const distFile = path.join(ROOT, 'dist', 'qrunker.user.js');
const metaFile = path.join(ROOT, 'dist', 'qrunker.meta.json');
const pkg = JSON.parse(readText(path.join(ROOT, 'package.json')));
const userscript = fs.readFileSync(distFile, 'utf8');
const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));

function extractPatchedClient() {
  const match = /var PAYLOAD = '([A-Za-z0-9+/=]+)';/.exec(userscript);
  assert.ok(match, 'payload assignment exists in the userscript');
  const gz = Buffer.from(match[1], 'base64');
  return zlib.gunzipSync(gz).toString('utf8');
}

test('production userscript metadata is self-contained and neutral', () => {
  assert.ok(userscript.startsWith('// ==UserScript==\n'));
  assert.match(userscript, /\/\/ @name\s+Page Preferences/);
  assert.doesNotMatch(userscript, /\/\/ @name.*(cheat|hack|aimbot)/i);
  assert.match(userscript, new RegExp('// @version\\s+' + pkg.version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(userscript, /\/\/ @match\s+\*:\/\/\*\.krunker\.io\/\*/);
  assert.match(userscript, /\/\/ @match\s+\*:\/\/\*\.browserfps\.com\/\*/);
  assert.match(userscript, /\/\/ @run-at\s+document-start/);
  assert.match(userscript, /\/\/ @grant\s+none/);
  assert.match(userscript, /\/\/ @noframes/);
  assert.doesNotMatch(userscript, /@require|@resource/);
  const header = userscript.slice(0, userscript.indexOf('// ==/UserScript=='));
  assert.doesNotMatch(header, /https?:\/\//, 'metadata must not pull remote resources');

  assert.equal(meta.name, 'qrunker');
  assert.equal(meta.version, pkg.version);
  assert.equal(meta.dev, false);
  assert.match(meta.clientVersion, /^\d+\.\d+\.\d+$/);
  assert.ok(meta.buildVersion.length > 12);
  assert.match(meta.identifiers.inputMethod, /^[^\s]+$/);
  assert.equal(meta.userscriptBytes, Buffer.byteLength(userscript));
  assert.equal(meta.sha256, crypto.createHash('sha256').update(Buffer.from(userscript, 'utf8')).digest('hex'));
  assert.equal(meta.payloadBase64Bytes, /var PAYLOAD = '([A-Za-z0-9+/=]+)';/.exec(userscript)[1].length);
  assert.ok(meta.payloadGzipBytes < 4 * 1024 * 1024);
  assert.ok(meta.userscriptBytes < 6 * 1024 * 1024);
});

test('bundled client carries the overlay inside the game IIFE with anti-cheat probes neutralized', () => {
  const client = extractPatchedClient();
  assert.ok(Buffer.byteLength(client, 'utf8') > 12_000_000, 'full game client bundled');
  assert.ok(client.includes('function qrunkerInstall(api, opts) {'));
  assert.ok(client.includes('var __qrUiHandle = qrunkerInstall({'));
  assert.ok(client.startsWith('window.JfCzGzvGIQB8rrJX = window.setTimeout;'));
  assert.ok(client.includes('overlay: ' + meta.identifiers.overlay + ','));
  assert.ok(client.includes('inputMethod: "' + meta.identifiers.inputMethod + '",'));
  assert.ok(client.includes('getAccount: function () { return ' + meta.identifiers.account + '; },'));
  assert.ok(client.includes('dev: false'));
  assert.ok(client.includes('version: "' + meta.clientVersion + '"'));

  assert.equal(client.includes('window.__qrDev'), false, 'dev handle stripped from production');
  assert.equal(userscript.includes('__qrDev'), false);
  assert.equal(client.includes('AimbaeShiro'), false);
  assert.equal(client.includes('GameSketchers'), false);
  assert.equal(client.includes('_commandLineAPI'), false, 'console trap removed');
  assert.equal(client.includes('window.utilities'), false, 'utilities probe removed');
  assert.equal(client.includes('0x1388'), false, 'redirect sabotage removed');
  assert.equal(client.includes('Reflect.getOwnPropertyDescriptor(Object.prototype, "createDate")'), false);
  assert.ok(client.includes('], 16, 18, false, false, false, false, false, false, undefined, false, false);'));
  assert.equal(meta.patches.sabotageRemoved, false, 'vendor snapshot is already clean');
  assert.equal(meta.patches.utilitiesCheckRemoved, 1);
  assert.equal(meta.patches.consoleTrapRemoved, 1);
  assert.equal(meta.patches.enterGameFlagsCleaned, 1);

  assert.doesNotMatch(client, /defineProperty\(Object\.prototype/);
  assert.doesNotMatch(client, /Object\.prototype\.[A-Za-z_$]+\s*=/);
  assert.doesNotMatch(client, /window\.__qr[A-Za-z]/);
  assert.ok(client.includes("const STORE_KEY = 'kro_setngss_uiLayout';"));
  assert.ok(client.includes("const STORE_SALT = 'qr|4f2a|layout';"));
});

test('loader only blocks the index bootstrap and decompresses the payload', () => {
  assert.ok(userscript.includes('var DEV = false;'));
  assert.ok(userscript.includes('var started = false;'));
  assert.ok(userscript.includes("if (node && node.nodeType === 1"));
  assert.ok(userscript.includes("node.src.indexOf('/static/index-') !== -1"));
  assert.ok(userscript.includes("new DecompressionStream('gzip')"));
  assert.ok(userscript.includes('new Function(code)();'));
  assert.ok(userscript.includes('installSeekBridge'));
  assert.ok(userscript.includes("parsed.pathname.indexOf('/seek-game')"));
  assert.ok(userscript.includes('XMLHttpRequest'));
  assert.ok(userscript.includes("window.fetch = new Proxy(mainFetch"));
  assert.equal(userscript.includes('__PAYLOAD_B64__'), false);
  assert.equal(userscript.includes('__QR_DEV__'), false);
});

test('redirect trap stripper removes the obfuscated block and leaves surrounding code intact', () => {
  const padding = '// ' + 'x'.repeat(1800) + '\n';
  const trap = [
    'function decoder(a, b) {',
    '  a = a - 0x1ed;',
    '  const table = buildTable();',
    '  let value = table[a];',
    '  return value;',
    '}',
    padding + '(function (rot, target) {',
    '  const dec = decoder, list = rot();',
    '  while (true) {',
    '    try {',
    '      const sum = parseInt(dec(0x1)) / 1;',
    '      if (sum === target) break;',
    '      else list.push(list.shift());',
    '    } catch (e) { list.push(list.shift()); }',
    '  }',
    '}(tableFn, 0x73677), function (win) {',
    '  win.setTimeout(function () {',
    "    new win['Function']('try{location.replace(url);}catch(e){}')();",
    '  }, 0x1388);',
    '}(window));'
  ].join('\n');
  const source = 'const before = 1;\n' + trap + '\nconst after = 2;\n';
  const result = stripSabotage(source);
  assert.equal(result.removed, true);
  assert.ok(result.source.includes('const before = 1;'));
  assert.ok(result.source.includes('const after = 2;'));
  assert.equal(result.source.includes('0x1388'), false);
  assert.equal(result.source.includes('0x73677'), false);
  assert.equal(result.source.includes('function decoder'), false);
  const again = stripSabotage(result.source);
  assert.equal(again.removed, false);
  assert.equal(again.source, result.source);
});

test('patchClient extracts identifiers, applies every patch and parses the result', () => {
  const raw = readText(VENDOR_FILE);
  const rawHash = crypto.createHash('sha256').update(raw).digest('hex');
  const patched = patchClient(raw, { pkgVersion: pkg.version, clientHash: rawHash, dev: false });
  assert.equal(patched.ids.version, '10.0.11');
  assert.match(patched.ids.overlay, /^[^\s]+$/);
  assert.match(patched.ids.account, /^[^\s]+$/);
  assert.equal(patched.ids.inputMethod, 'G9eu9l');
  assert.equal(patched.patches.sabotageRemoved, false);
  assert.equal(patched.patches.utilitiesCheckRemoved, 1);
  assert.equal(patched.patches.consoleTrapRemoved, 1);
  assert.equal(patched.patches.enterGameFlagsCleaned, 1);
  assert.ok(patched.buildId.startsWith('v' + pkg.version + '-10.0.11-'));
  assert.equal(patched.code.includes('window.__qrDev'), false);
  assert.ok(patched.code.includes('], 16, 18, false, false, false, false, false, false, undefined, false, false);'));
  assert.doesNotThrow(() => new Function(patched.code));
  // The helper must be strict enough to reject missing anchors.
  assert.throws(() => patchClient(raw.replace('.ENTER_GAME, [', '.ENTER_GAME_X, ['), { pkgVersion: pkg.version, clientHash: rawHash }), /ENTER_GAME/);
});
