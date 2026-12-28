/* =========================================================
   storage.js – persistence in the browser
   - localStorage   : saved lists, winners history, settings
                      (kept across visits)
   - sessionStorage : which names were already picked from the
                      wheel. It is cleared when the tab is closed,
                      so every saved list comes back complete the
                      next time it is used.
   Every access is wrapped in try/catch: storage can be disabled
   (private mode, strict privacy settings) and the app must still
   work, just without remembering anything.
   ========================================================= */
(function (global) {
  'use strict';

  const STATE_KEY = 'wheelOfNames.state.v1';
  const DRAWN_KEY = 'wheelOfNames.drawn.v1';

  function read(getStore, key) {
    try {
      const raw = getStore().getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function write(getStore, key, value) {
    try {
      getStore().setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  const local = () => global.localStorage;
  const session = () => global.sessionStorage;

  global.AppStorage = {
    loadState: () => read(local, STATE_KEY),
    saveState: (state) => write(local, STATE_KEY, state),
    loadDrawn: () => read(session, DRAWN_KEY) || {},
    saveDrawn: (drawn) => write(session, DRAWN_KEY, drawn),
  };
})(window);
