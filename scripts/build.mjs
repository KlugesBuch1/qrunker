#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VENDOR_FILE = path.join(ROOT, 'vendor', 'client.js');
const LOADER_FILE = path.join(ROOT, 'src', 'client', 'loader.js');
const CHEAT_FILE = path.join(ROOT, 'src', 'client', 'cheat.js');
const META_FILE = path.join(ROOT, 'package.json');

function readText(file) {
  return fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
}

function stripSabotage(source) {
  const lines = source.split('\n');
  for (let i = 0; i < lines.length - 1; i++) {
    if (!/\},\s*0x1388\);\s*$/.test(lines[i])) continue;
    if (!/^\s*\}\(window\)\);\s*$/.test(lines[i + 1])) continue;
    let start = -1;
    for (let j = i; j >= Math.max(0, i - 90); j--) {
      if (/^-?\s*function\s+[^\s(]+\([^)]*\)\s*\{\s*$/.test(lines[j].trim())) {
        if (lines[j + 1] && /- 0x1ed;/.test(lines[j + 1])) {
          start = j;
          break;
        }
      }
    }
    if (start === -1) continue;
    let windowClose = -1;
    for (let k = i; k <= Math.min(lines.length - 1, i + 4); k++) {
      if (/^\s*\}\(window\)\);\s*$/.test(lines[k])) { windowClose = k; break; }
    }
    if (windowClose === -1) continue;
    const removed = lines.slice(start, windowClose + 1).join('\n');
    if (!/0x73677/.test(removed) || removed.length < 1500) continue;
    lines.splice(start, windowClose - start + 1);
    return { source: lines.join('\n'), removed: true };
  }
  return { source, removed: false };
}

function extractIdentifiers(source) {
  const overlayMatch = /var\s+([^\s=;{}]+)\s*=\s*([^\s=;{}]+)\.canvas\s*=\s*document\.getElementById\(\s*["']game-overlay["']\s*\)/.exec(source);
  if (!overlayMatch) throw new Error('Could not locate the overlay object (game-overlay canvas assignment).');
  const overlay = overlayMatch[2];
  if (!new RegExp('(?:^|[^\\w$])' + escapeRegExp(overlay) + '\\.render\\s*=\\s*function').test(source)) {
    throw new Error('Overlay object "' + overlay + '" has no render function.');
  }

  const loginIdx = source.indexOf('saveVal("krunker_haslogin", true);');
  if (loginIdx === -1) throw new Error('Could not locate the account login marker.');
  const loginWindow = source.slice(loginIdx, loginIdx + 8000);
  const accountMatch = /([^\s=;{},()]+)\s*=\s*new\s+[^\s=;{},()]+\([^;]*\bnull\b[^;]*\);/.exec(loginWindow);
  if (!accountMatch) throw new Error('Could not locate the account variable assignment.');
  const account = accountMatch[1];
  if (!new RegExp('\\bvar\\s+' + escapeRegExp(account) + '\\s*;').test(source)) {
    throw new Error('Account identifier "' + account + '" has no variable declaration.');
  }

  const customIdx = source.indexOf('process.env.CUSTOM_VERSION');
  if (customIdx === -1) throw new Error('Could not locate CUSTOM_VERSION marker.');
  const versionChunk = source.slice(Math.max(0, customIdx - 600), customIdx + 80);
  const versionMatch = /["'](\d+\.\d+\.\d+)["'];[\s\S]{0,220}?["']r\d+["'];[\s\S]{0,220}?=\s*process\.env\.CUSTOM_VERSION/.exec(versionChunk);
  const version = versionMatch ? versionMatch[1] : 'unknown';

  const buildMatch = /buildVersion:\s*["']([^"']+)["']/.exec(source);
  const buildVersion = buildMatch ? buildMatch[1] : 'unknown';

  const inputMatch = /this\.([^\s=;{},()]+)\s*=\s*function\s*\([^)]*\)\s*\{\s*this\.recon\s*=[\s\S]{0,1800}?this\.inputSN\s*=/.exec(source);
  if (!inputMatch) throw new Error('Could not locate the local player input method.');
  const inputMethod = inputMatch[1];

  return { overlay, account, inputMethod, version, buildVersion };
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function countMatches(source, regex) {
  regex.lastIndex = 0;
  let count = 0;
  while (regex.exec(source)) count++;
  return count;
}

function patchClient(source, options) {
  options = options || {};
  const patches = {};

  const stripped = stripSabotage(source);
  let out = stripped.source;
  patches.sabotageRemoved = stripped.removed;
  if (/AimbaeShiro|GameSketchers/.test(out)) throw new Error('Unexpected upstream redirect reference remains in client source.');

  // Official loader prefixes the client with this timeout shim before evaluation.
  // The deobfuscated inner source assigns the global later, so recreate the prefix
  // only when the source does not already initialize it near the top.
  if (!/window\.JfCzGzvGIQB8rrJX\s*=/.test(out.slice(0, 800))) {
    out = 'window.JfCzGzvGIQB8rrJX = window.setTimeout; window.JfCzGzvGIQB8rrJX.isProxy = true;\n' + out;
  }

  const utilitiesRe = /if\s*\(\s*window\.utilities\s*\)\s*\{[^{}]*\}/g;
  const utilitiesCount = countMatches(out, utilitiesRe);
  if (utilitiesCount > 0) out = out.replace(utilitiesRe, 'if (false) {}');
  else if (out.indexOf('window.utilities') !== -1) throw new Error('window.utilities check present in an unexpected shape.');
  patches.utilitiesCheckRemoved = utilitiesCount;
  if (out.indexOf('window.utilities') !== -1) throw new Error('window.utilities check still present after patch.');

  const consoleRe = /Object\.defineProperty\(console,\s*["']_commandLineAPI["'],\s*\{\s*get:\s*function\s*\(\)\s*\{\s*throw\s*["']{2};\s*\}\s*\}\);/g;
  const consoleCount = countMatches(out, consoleRe);
  if (consoleCount > 0) out = out.replace(consoleRe, '0;');
  else if (out.indexOf('_commandLineAPI') !== -1) throw new Error('console trap present in an unexpected shape.');
  patches.consoleTrapRemoved = consoleCount;
  if (out.indexOf('_commandLineAPI') !== -1) throw new Error('console trap still present after patch.');

  const lines = out.split('\n');
  let enterGameFixed = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.indexOf('.ENTER_GAME, [') === -1 || line.indexOf('], 16, 18,') === -1) continue;
    const cut = line.lastIndexOf('], 16, 18,');
    if (cut === -1 || !/\);\s*$/.test(line)) continue;
    const before = line.slice(0, cut);
    const after = '], 16, 18, false, false, false, false, false, false, undefined, false, false);';
    lines[i] = before + after;
    enterGameFixed++;
  }
  if (enterGameFixed !== 1) throw new Error('Expected exactly one ENTER_GAME anti-cheat tail, found ' + enterGameFixed + '.');
  out = lines.join('\n');
  patches.enterGameFlagsCleaned = enterGameFixed;
  if (/Reflect\.getOwnPropertyDescriptor\(Object\.prototype,\s*["']createDate["']\)/.test(out)) throw new Error('Object.prototype tamper probe still present.');
  if (/window\.hasOwnProperty\([^\n]*\)/.test(out) && /chonkercheats/.test(out)) {
    // The probe value is still constructed elsewhere; the packet flag itself was cleared above.
  }

  const ids = extractIdentifiers(out);
  const cheatSource = readText(CHEAT_FILE).trimEnd();
  const closeMarker = '\n})();';
  const closeIdx = out.lastIndexOf(closeMarker);
  if (closeIdx === -1) throw new Error('Could not locate the outer IIFE closing marker.');
  const tail = out.slice(closeIdx, closeIdx + 120);
  if (tail.indexOf('//# sourceMappingURL') === -1 && tail.indexOf('\n') === 3) {
    // Still a valid closing marker even without a source map comment.
  }
  const buildId = 'v' + (options.pkgVersion || '0.0.0') + '-' + ids.version + '-' + (options.clientHash || '').slice(0, 8);
  const dev = !!options.dev;
  const bootstrap = [
    '',
    '  /* bundled preferences overlay */',
    cheatSource,
    '  var __qrUiHandle = qrunkerInstall({',
    '    overlay: ' + ids.overlay + ',',
    '    inputMethod: ' + JSON.stringify(ids.inputMethod) + ',',
    '    getAccount: function () { return ' + ids.account + '; },',
    '    version: ' + JSON.stringify(ids.version) + ',',
    '    build: ' + JSON.stringify(buildId),
    '  }, { dev: ' + (dev ? 'true' : 'false') + ' });',
    dev ? '  window.__qrDev = __qrUiHandle;' : '',
    ''
  ].join('\n');
  out = out.slice(0, closeIdx) + '\n' + bootstrap + out.slice(closeIdx);

  try {
    // Parse only; nothing is executed.
    // eslint-disable-next-line no-new-func
    new Function(out);
  } catch (error) {
    throw new Error('Patched client failed to parse: ' + (error && error.message));
  }

  return { code: out, ids, patches, buildId };
}

function makeMetadata(pkg, opts) {
  return [
    '// ==UserScript==',
    '// @name         Page Preferences',
    '// @namespace    local.ui.prefs',
    '// @version      ' + pkg.version,
    '// @description  Local overlay for display and input preferences.',
    '// @match        *://*.krunker.io/*',
    '// @match        *://*.browserfps.com/*',
    '// @exclude      *://*.krunker.io/social*',
    '// @exclude      *://*.krunker.io/editor*',
    '// @exclude      *://*.krunker.io/viewer*',
    '// @exclude      *://*.browserfps.com/social*',
    '// @exclude      *://*.browserfps.com/editor*',
    '// @exclude      *://*.browserfps.com/viewer*',
    '// @run-at       document-start',
    '// @grant        none',
    '// @noframes',
    '// ==/UserScript==',
    ''
  ].join('\n');
}

function buildUserscript(options) {
  options = options || {};
  const pkg = options.pkg || JSON.parse(readText(META_FILE));
  const vendorFile = options.vendorFile || VENDOR_FILE;
  const raw = readText(vendorFile);
  const clientHash = crypto.createHash('sha256').update(raw).digest('hex');
  const patched = patchClient(raw, {
    pkgVersion: pkg.version,
    clientHash: clientHash,
    dev: !!options.dev
  });
  const clientBytes = Buffer.from(patched.code, 'utf8');
  const gz = zlib.gzipSync(clientBytes, { level: 9 });
  const b64 = gz.toString('base64');
  const dev = !!options.dev;
  let loader = readText(LOADER_FILE);
  if (loader.indexOf("'__PAYLOAD_B64__'") === -1) throw new Error('Loader payload placeholder missing.');
  if (loader.indexOf('__QR_DEV__') === -1) throw new Error('Loader dev placeholder missing.');
  loader = loader.replace("'__PAYLOAD_B64__'", "'" + b64 + "'");
  loader = loader.replace('__QR_DEV__', dev ? 'true' : 'false');
  const code = makeMetadata(pkg, patched) + loader;
  const bytes = Buffer.from(code, 'utf8');
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  const meta = {
    name: 'qrunker',
    version: pkg.version,
    clientVersion: patched.ids.version,
    clientVersionFull: patched.ids.version,
    buildVersion: patched.ids.buildVersion,
    buildId: patched.buildId,
    dev: dev,
    clientBytes: clientBytes.length,
    payloadGzipBytes: gz.length,
    payloadBase64Bytes: b64.length,
    userscriptBytes: bytes.length,
    sha256: sha256,
    patches: patched.patches,
    identifiers: { overlay: patched.ids.overlay, account: patched.ids.account, inputMethod: patched.ids.inputMethod }
  };
  return { code, meta, patched: patched.code };
}

function parseArgs(argv) {
  const args = { dev: false, out: null, vendor: null, meta: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dev') args.dev = true;
    else if (a === '--out') { args.out = argv[++i]; }
    else if (a === '--vendor') { args.vendor = argv[++i]; }
    else if (a === '--no-meta') args.meta = false;
    else if (a === '--help' || a === '-h') args.help = true;
    else throw new Error('Unknown argument: ' + a);
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('Usage: node scripts/build.mjs [--dev] [--out file] [--vendor file] [--no-meta]');
    return;
  }
  const built = buildUserscript({
    dev: args.dev,
    vendorFile: args.vendor ? path.resolve(args.vendor) : VENDOR_FILE
  });
  let outFile;
  let metaFile = null;
  if (args.out) {
    outFile = path.resolve(args.out);
  } else {
    outFile = path.join(ROOT, 'dist', args.dev ? 'qrunker.dev.user.js' : 'qrunker.user.js');
    metaFile = args.meta ? path.join(ROOT, 'dist', args.dev ? 'qrunker.dev.meta.json' : 'qrunker.meta.json') : null;
  }
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, built.code, 'utf8');
  if (metaFile) {
    fs.mkdirSync(path.dirname(metaFile), { recursive: true });
    fs.writeFileSync(metaFile, JSON.stringify(built.meta, null, 2) + '\n', 'utf8');
  }
  console.log('Built ' + path.relative(ROOT, outFile));
  console.log('  client ' + built.meta.clientVersion + ' (' + built.meta.buildVersion.slice(0, 12) + '…)');
  console.log('  client js ' + (built.meta.clientBytes / 1048576).toFixed(2) + ' MiB');
  console.log('  payload gzip ' + (built.meta.payloadGzipBytes / 1048576).toFixed(2) + ' MiB');
  console.log('  userscript ' + (built.meta.userscriptBytes / 1048576).toFixed(2) + ' MiB');
  console.log('  sha256 ' + built.meta.sha256);
}

export {
  ROOT,
  VENDOR_FILE,
  LOADER_FILE,
  CHEAT_FILE,
  readText,
  stripSabotage,
  extractIdentifiers,
  patchClient,
  makeMetadata,
  buildUserscript
};

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    main();
  } catch (error) {
    console.error('Build failed: ' + (error && error.stack || error));
    process.exitCode = 1;
  }
}
