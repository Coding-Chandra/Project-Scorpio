/**
 * Notoz App Version Definition
 * Version: 2.6.093
 */
const VERSION = '2.6.093';

if (typeof window !== 'undefined') {
  window.__NOTOZ_VERSION = VERSION;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { VERSION };
}
