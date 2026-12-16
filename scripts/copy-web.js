/**
 * copy-web.js
 * ──────────────────────────────────────────────────────────────────────────────
 * Copies the web app source files into the `www/` directory that Capacitor
 * uses as `webDir`. This lets you keep your source at the repo root and 
 * Capacitor's output separate.
 *
 * Excludes: node_modules, android, www, .git, package*, capacitor*, scripts
 * Preserves: capacitor-bridge.js, capacitor-native.css, error.html in www/
 * ──────────────────────────────────────────────────────────────────────────────
 */

const fs = require('fs');
const path = require('path');

let esbuild = null;
try {
  esbuild = require('esbuild');
} catch (_) {
  esbuild = null;
}

let minifiedCount = 0;
let savedBytes = 0;

const ROOT = path.resolve(__dirname, '..');
const WWW = path.join(ROOT, 'www');

const EXCLUDE = new Set([
  'node_modules', 'android', 'www', 'ota-out', '.git', '.github', 'scripts',
  'package.json', 'package-lock.json',
  'SECURITY-REVIEW.md',
  'capacitor.config.json', 'capacitor.config.ts',
  'structure.ini', 'working of sw'
]);

// Files that live only in www/ and should NOT be deleted
const WWW_ONLY = new Set([
  'capacitor-bridge.js',
  'capacitor-native.css',
  'error.html',
  'vendor'
]);

function shouldSkip(name) {
  if (name.startsWith('.') && name !== '.well-known') return true;
  if (name.endsWith('.backup.old') || name.endsWith('.bak') || name.endsWith('.old') || name.endsWith('.tmp')) return true;
  if (name === 'structure.ini' || name === 'working of sw' || name === 'Thumbs.db' || name === '.DS_Store') return true;
  if (name === 'notoz-recovery' || name === 'node_modules') return true;
  return false;
}

function shouldMinifyAsset(src) {
  if (!esbuild) return null;
  const rel = path.relative(ROOT, src).replace(/\\/g, '/');
  if (!rel.startsWith('app/src/js/') && !rel.startsWith('app/src/css/')) return null;
  if (rel.includes('/vendor/') || rel.endsWith('.min.js') || rel.endsWith('.min.css')) return null;
  if (rel.endsWith('.js')) return 'js';
  if (rel.endsWith('.css')) return 'css';
  return null;
}

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      if (shouldSkip(entry)) continue;
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    const loader = shouldMinifyAsset(src);
    if (loader) {
      try {
        const raw = fs.readFileSync(src, 'utf8');
        const result = esbuild.transformSync(raw, {
          loader,
          minify: true,
          legalComments: 'none',
        });
        fs.writeFileSync(dest, result.code, 'utf8');
        minifiedCount += 1;
        savedBytes += Math.max(0, Buffer.byteLength(raw, 'utf8') - Buffer.byteLength(result.code, 'utf8'));
        return;
      } catch (err) {
        console.warn(`[copy-web] Minify skipped for ${path.basename(src)}: ${err.message}`);
      }
    }
    fs.copyFileSync(src, dest);
  }
}

function cleanWww() {
  if (!fs.existsSync(WWW)) {
    fs.mkdirSync(WWW, { recursive: true });
    return;
  }
  for (const entry of fs.readdirSync(WWW)) {
    if (WWW_ONLY.has(entry)) continue;
    const full = path.join(WWW, entry);
    try {
      fs.rmSync(full, { recursive: true, force: true });
    } catch (err) {
      if (err && (err.code === 'EPERM' || err.code === 'EBUSY')) {
        console.warn(`[copy-web] Skipping locked entry: ${entry}`);
      } else {
        throw err;
      }
    }
  }
}

function main() {
  console.log('[copy-web] Cleaning www/ ...');
  cleanWww();

  console.log('[copy-web] Copying source files → www/ ...');
  for (const entry of fs.readdirSync(ROOT)) {
    if (EXCLUDE.has(entry) || shouldSkip(entry)) continue;
    const src = path.join(ROOT, entry);
    const dest = path.join(WWW, entry);
    copyRecursive(src, dest);
  }

  if (minifiedCount > 0) {
    console.log(`[copy-web] Minified ${minifiedCount} JS/CSS files (saved ${(savedBytes / 1024).toFixed(1)} KB).`);
  }
  console.log('[copy-web] ✓ Done.');
}

main();
