/**
 * Notoz App Version Definition
 * Version: 2.7.07
 */
const VERSION = '2.7.07';

if (typeof window !== 'undefined') {
  window.__NOTOZ_VERSION = VERSION;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { VERSION };
}
