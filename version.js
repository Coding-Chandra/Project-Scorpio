/**
 * Notoz App Version Definition
 * Version: 2.6.100
 */
const VERSION = '2.6.100';

if (typeof window !== 'undefined') {
  window.__NOTOZ_VERSION = VERSION;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { VERSION };
}
