/**
 * Native (Capacitor) OTA update manager.
 * Same UX as cache-update.js: no auto updates, user taps -> download -> apply.
 *
 * Requires:  npm i @capgo/capacitor-updater @capacitor/app @capacitor/browser
 * capacitor.config:  plugins: { CapacitorUpdater: { autoUpdate: false } }
 *
 * Exposes the same globals cache-update.js uses, so settings UI needs no changes.
 */

const GITHUB_REPO = 'Coding-Chandra/Project-Scorpio';
const API_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases/tags/ota`;
const MANIFEST_URL =
  `https://github.com/${GITHUB_REPO}/releases/download/ota/latest.json`;
const RAW_CHANGELOG_URL =
  `https://raw.githubusercontent.com/${GITHUB_REPO}/main/changelog.json`;

let pending = null;            // { version, url, native, apkUrl }
let needsFullApk = false;
let updateAvailable = false;

function getCapacitor() {
  if (typeof window !== 'undefined' && window.Capacitor) {
    return window.Capacitor;
  }
  return null;
}

function getPlugins() {
  const cap = getCapacitor();
  return cap?.Plugins || {};
}

const isNative = () => {
  const cap = getCapacitor();
  return typeof cap !== 'undefined' && cap !== null && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform();
};

// "2.5.017" vs "2.5.016" -> true. Compares numerically per segment.
function isNewer(a, b) {
  const pa = String(a).replace(/^v/, '').split('.').map(Number);
  const pb = String(b).replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
}

async function installedWebVersion() {
  const updater = getPlugins().CapacitorUpdater;
  const app = getPlugins().App;

  if (updater && typeof updater.current === 'function') {
    try {
      const { bundle } = await updater.current();
      // 'builtin' = the web files shipped inside the APK
      if (bundle && bundle.version && bundle.version !== 'builtin') return bundle.version;
    } catch (_) {}
  }

  if (app && typeof app.getInfo === 'function') {
    try {
      const info = await app.getInfo();
      if (info && info.version) return info.version;          // fall back to the shell's versionName
    } catch (_) {}
  }

  if (typeof window !== 'undefined' && window.__NOTOZ_VERSION) {
    return window.__NOTOZ_VERSION;
  }

  return 'Unknown';
}

function normalizeChangelog(raw) {
  if (Array.isArray(raw)) {
    return raw
      .map(item => String(item ?? '').trim().replace(/^[-*•]\s+/, ''))
      .filter(Boolean);
  }
  if (typeof raw === 'string') {
    return raw
      .split(/\r?\n/)
      .map(line => line.trim().replace(/^[-*•]\s+/, ''))
      .filter(Boolean);
  }
  return [];
}

async function fetchChangelogForVersion(version) {
  const cleanVer = String(version || '').replace(/^v/, '');
  if (!cleanVer) return [];
  const http = getPlugins().CapacitorHttp;
  const pick = (list) => {
    if (!Array.isArray(list)) return [];
    const hit = list.find(e => String(e?.version || '').replace(/^v/, '') === cleanVer);
    return normalizeChangelog(hit?.highlights);
  };

  try {
    if (http && typeof http.get === 'function') {
      const res = await Promise.race([
        http.get({
          url: `${RAW_CHANGELOG_URL}?t=${Date.now()}`,
          headers: { 'Accept': 'application/json', 'Cache-Control': 'no-cache' },
          connectTimeout: 3000,
          readTimeout: 3000
        }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3500))
      ]);
      if (res && res.status >= 200 && res.status < 300) {
        const parsed = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
        const items = pick(parsed);
        if (items.length) return items;
      }
    }
  } catch (_) {}

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(`${RAW_CHANGELOG_URL}?t=${Date.now()}`, { cache: 'no-store', signal: controller.signal });
      if (res.ok) return pick(await res.json());
    } finally {
      clearTimeout(timer);
    }
  } catch (_) {}

  return [];
}

async function withFallbackChangelog(manifest) {
  if (!manifest || (Array.isArray(manifest.changelog) && manifest.changelog.length)) {
    return manifest;
  }
  const fallback = await fetchChangelogForVersion(manifest.version);
  return { ...manifest, changelog: fallback };
}

async function fetchManifest() {
  const http = getPlugins().CapacitorHttp;

  // 1. Primary Method: Query GitHub API directly for the 'ota' release
  // api.github.com sends Access-Control-Allow-Origin: * and returns 200 OK directly with NO 302 redirects!
  try {
    let apiData = null;

    if (http && typeof http.get === 'function') {
      try {
        const res = await Promise.race([
          http.get({
            url: `${API_URL}?t=${Date.now()}`,
            headers: {
              'Accept': 'application/vnd.github.v3+json',
              'User-Agent': 'Project-Scorpio',
              'Cache-Control': 'no-cache'
            },
            connectTimeout: 5000,
            readTimeout: 5000
          }),
          new Promise((_, reject) => setTimeout(() => reject(new Error('CapacitorHttp timeout')), 6000))
        ]);
        if (res && res.status >= 200 && res.status < 300) {
          apiData = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
        }
      } catch (e) {
        console.warn('[Native Update] Native HTTP API check failed:', e?.message || e);
      }
    }

    if (!apiData) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      try {
        const res = await fetch(`${API_URL}?t=${Date.now()}`, {
          headers: {
            'Accept': 'application/vnd.github.v3+json',
            'Cache-Control': 'no-cache'
          },
          signal: controller.signal
        });
        if (res.ok) {
          apiData = await res.json();
        }
      } catch (e) {
        console.warn('[Native Update] Browser fetch API check failed:', e?.message || e);
      } finally {
        clearTimeout(timer);
      }
    }

    if (apiData) {
      // First check if release body contains valid JSON manifest
      if (apiData.body) {
        try {
          const parsed = JSON.parse(apiData.body.trim());
          if (parsed && parsed.version) {
            console.log('[Native Update] Resolved OTA manifest from release body:', parsed.version);
            return await withFallbackChangelog({
              version: String(parsed.version).replace(/^v/, ''),
              native: String(parsed.native || '1'),
              checksum: parsed.checksum || '',
              url: parsed.url || `https://github.com/${GITHUB_REPO}/releases/download/ota/notoz-${parsed.version}.zip`,
              changelog: normalizeChangelog(parsed.changelog)
            });
          }
        } catch (_) {}
      }

      // Check assets for newest notoz-*.zip
      if (Array.isArray(apiData.assets)) {
        const bundles = apiData.assets
          .map(a => {
            const m = (a.name || '').match(/^notoz-([0-9.]+)\.zip$/);
            return m ? { version: m[1], url: a.browser_download_url } : null;
          })
          .filter(Boolean);

        if (bundles.length > 0) {
          bundles.sort((a, b) => (isNewer(a.version, b.version) ? -1 : 1));
          const best = bundles[0];
          console.log('[Native Update] Resolved OTA manifest from assets:', best.version);
          return await withFallbackChangelog({
            version: best.version,
            url: best.url,
            native: '1',
            checksum: '',
            changelog: normalizeChangelog(apiData.body)
          });
        }
      }
    }
  } catch (err) {
    console.warn('[Native Update] GitHub API check encountered error:', err);
  }

  // 2. Secondary Fallback: Fetch latest.json directly (handling 301/302 redirects)
  try {
    if (http && typeof http.get === 'function') {
      let res = await Promise.race([
        http.get({
          url: `${MANIFEST_URL}?t=${Date.now()}`,
          headers: { 'Accept': 'application/json', 'Cache-Control': 'no-cache' },
          connectTimeout: 5000,
          readTimeout: 5000
        }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('CapacitorHttp timeout')), 6000))
      ]);

      if (res && (res.status === 301 || res.status === 302)) {
        const loc = res.headers?.Location || res.headers?.location;
        if (loc) {
          res = await Promise.race([
            http.get({
              url: loc,
              connectTimeout: 5000,
              readTimeout: 5000
            }),
            new Promise((_, reject) => setTimeout(() => reject(new Error('CapacitorHttp timeout')), 6000))
          ]);
        }
      }

      if (res && res.status >= 200 && res.status < 300) {
        const data = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
        return await withFallbackChangelog({
          version: String(data.version).replace(/^v/, ''),
          native: String(data.native || '1'),
          checksum: data.checksum || '',
          url: data.url,
          changelog: normalizeChangelog(data.changelog)
        });
      }
    }
  } catch (err) {
    console.warn('[Native Update] Direct manifest fallback failed:', err);
  }

  return null;
}

export async function initNativeUpdater() {
  if (!isNative()) return false;

  const updater = getPlugins().CapacitorUpdater;

  // MUST run on every launch, otherwise the plugin rolls back to the last good bundle
  if (updater && typeof updater.notifyAppReady === 'function') {
    try {
      await updater.notifyAppReady();
    } catch (e) {
      console.warn('[Native Update] notifyAppReady error:', e);
    }
  }

  const v = await installedWebVersion();
  const el = document.getElementById('buildNumberDisplay');
  if (el) el.textContent = `Build: ${v}`;

  setTimeout(checkNativeUpdate, 1500);
  return true;
}

export async function checkNativeUpdate() {
  try {
    const latest = await fetchManifest();
    if (!latest || !latest.version) {
      updateAvailable = false;
      needsFullApk = false;
      pending = null;
      window.__nativeUpdate = { updateAvailable: false, needsFullApk: false, pending: null };
      if (typeof window.updateButtonUI === 'function') {
        window.updateButtonUI(false);
      }
      return false;
    }

    const app = getPlugins().App;
    let shell = '0.0.0';
    if (app && typeof app.getInfo === 'function') {
      try {
        shell = (await app.getInfo()).version;
      } catch (_) {}
    }
    const web = await installedWebVersion();

    // Also check recent GitHub Releases for standalone APK updates (e.g. v2.7.2 pushed without an OTA)
    let newerApkRelease = null;
    try {
      const http = getPlugins().CapacitorHttp;
      let releases = null;
      const relUrl = `https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=6&t=${Date.now()}`;
      if (http && typeof http.get === 'function') {
        const r = await Promise.race([
          http.get({ url: relUrl, headers: { 'Accept': 'application/vnd.github.v3+json' }, connectTimeout: 4000, readTimeout: 4000 }),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 4500))
        ]);
        if (r && r.status >= 200 && r.status < 300) {
          releases = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
        }
      } else {
        const r = await fetch(relUrl, { headers: { 'Accept': 'application/vnd.github.v3+json' } });
        if (r.ok) releases = await r.json();
      }
      if (Array.isArray(releases)) {
        for (const rel of releases) {
          if (!rel || rel.draft || rel.tag_name === 'ota') continue;
          const tagVer = String(rel.tag_name || '').replace(/^v/, '');
          if (!/^\d+\.\d+\.\d+/.test(tagVer)) continue;
          const apkAsset = Array.isArray(rel.assets)
            ? rel.assets.find(a => /\.apk$/i.test(a.name || ''))
            : null;
          if (apkAsset && isNewer(tagVer, shell)) {
            if (!newerApkRelease || isNewer(tagVer, newerApkRelease.version)) {
              newerApkRelease = {
                version: tagVer,
                native: tagVer,
                apkUrl: apkAsset.browser_download_url,
                changelog: normalizeChangelog(rel.body),
              };
            }
          }
        }
      }
    } catch (_) {}

    // Strict native compatibility gate: older shells (e.g. 2.5.xxx) must upgrade APK when required
    // and never receive incompatible OTA zip URLs.
    const requiredNative = latest.minNative || latest.native;
    const shellMajorMinor = String(shell || '').replace(/^v/, '').split('.').slice(0, 2).join('.');
    const targetMajorMinor = latest.majorMinor || String(latest.version || '').replace(/^v/, '').split('.').slice(0, 2).join('.');
    const majorMinorMismatch = Boolean(shellMajorMinor && targetMajorMinor && shellMajorMinor !== targetMajorMinor && isNewer(targetMajorMinor + '.0', shellMajorMinor + '.0'));
    needsFullApk = Boolean(newerApkRelease || (requiredNative && isNewer(requiredNative, shell)) || majorMinorMismatch);
    updateAvailable = needsFullApk || isNewer(latest.version, web);
    pending = needsFullApk
      ? { ...(newerApkRelease || latest), url: null, checksum: null }
      : latest;

    window.__nativeUpdate = { updateAvailable, needsFullApk, pending };
    if (typeof window.updateButtonUI === 'function') {
      window.updateButtonUI(updateAvailable);
    }
    return updateAvailable;
  } catch (e) {
    console.warn('[Native Update] check failed:', e);
    return false;
  }
}

async function resolveLatestApkAssetUrl() {
  if (pending?.apkUrl && /\.apk(\?|$)/i.test(pending.apkUrl)) {
    return pending.apkUrl;
  }
  const endpoints = [
    `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`,
    pending?.native ? `https://api.github.com/repos/${GITHUB_REPO}/releases/tags/v${String(pending.native).replace(/^v/, '')}` : null,
  ].filter(Boolean);

  for (const apiUrl of endpoints) {
    try {
      const res = await fetch(apiUrl, { cache: 'no-store' });
      if (!res.ok) continue;
      const release = await res.json();
      const assets = Array.isArray(release?.assets) ? release.assets : [];
      const apks = assets.filter(a => typeof a?.name === 'string' && a.name.toLowerCase().endsWith('.apk') && a.browser_download_url);
      if (apks.length > 0) {
        const preferred = apks.find(a => /release/i.test(a.name)) || apks[0];
        return preferred.browser_download_url;
      }
    } catch (_) {}
  }
  return null;
}

export async function performNativeUpdate(onProgress) {
  if (!pending) throw new Error('No update pending');

  if (needsFullApk || !pending.url) {
    // Native shell update required: strictly block OTA zip download and route to APK installer/release
    const nativeBridge = typeof window !== 'undefined' ? window.NotozNativeBridge : null;
    if (nativeBridge && typeof nativeBridge.downloadAndInstallApk === 'function') {
      const apkAssetUrl = await resolveLatestApkAssetUrl();
      if (apkAssetUrl) {
        onProgress?.(0);
        await new Promise((resolve, reject) => {
          window.__onApkUpdateProgress = (pct) => {
            onProgress?.(Number(pct) || 0);
          };
          window.__onApkUpdateDone = (ok, errMsg) => {
            delete window.__onApkUpdateProgress;
            delete window.__onApkUpdateDone;
            if (ok) resolve();
            else reject(new Error(errMsg || 'APK download failed'));
          };
          const started = nativeBridge.downloadAndInstallApk(apkAssetUrl);
          if (!started) {
            delete window.__onApkUpdateProgress;
            delete window.__onApkUpdateDone;
            reject(new Error('Could not start APK download'));
          }
        });
        return;
      }
    }

    // Fallback for older shells without in-app APK downloader
    const browser = getPlugins().Browser;
    const targetUrl = pending.apkUrl || `https://github.com/${GITHUB_REPO}/releases/latest`;
    if (browser && typeof browser.open === 'function') {
      await browser.open({ url: targetUrl });
    } else {
      window.open(targetUrl, '_blank');
    }
    return;
  }

  const updater = getPlugins().CapacitorUpdater;
  if (!updater || typeof updater.download !== 'function') {
    throw new Error('CapacitorUpdater plugin not available');
  }

  let listener = null;
  if (typeof updater.addListener === 'function') {
    listener = await updater.addListener('download', e => {
      onProgress?.(e.percent);     // 0-100
    });
  }

  try {
    const downloadOpts = {
      url: pending.url,
      version: pending.version,
    };
    if (pending.checksum) {
      downloadOpts.checksum = pending.checksum;
    }
    const bundle = await updater.download(downloadOpts);
    onProgress?.(100, 'restarting');

    const nativeBridge = typeof window !== 'undefined' ? window.NotozNativeBridge : null;
    const canColdRestart = Boolean(nativeBridge && typeof nativeBridge.scheduleAppRestart === 'function');

    if (canColdRestart) {
      // Schedule full process kill + relaunch on the native Android Looper before updater.set() destroys the JS context.
      nativeBridge.scheduleAppRestart(500);
      try {
        await updater.set(bundle);
      } catch (err) {
        nativeBridge.cancelScheduledRestart?.();
        throw err;
      }
    } else {
      await updater.set(bundle);   // fallback for older APK shells without Phoenix restart bridge
    }
  } finally {
    if (listener && typeof listener.remove === 'function') {
      listener.remove();
    }
  }
}

export { isNative };

// Expose globals for non-module callers and debugging
if (typeof window !== 'undefined') {
  window.initNativeUpdater = initNativeUpdater;
  window.checkNativeUpdate = checkNativeUpdate;
  window.performNativeUpdate = performNativeUpdate;
  window.isNativePlatform = isNative;
}
