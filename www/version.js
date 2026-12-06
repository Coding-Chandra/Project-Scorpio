/**
 * Notoz App Version Definition
 * Version: 2.6.089
 */
const VERSION = '2.6.089';

if (typeof window !== 'undefined') {
  window.__NOTOZ_VERSION = VERSION;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { VERSION };
}
