/* Token store for extension pages and the service worker only.
 * Lives in the extension origin's IndexedDB, which content scripts (page origin) cannot open,
 * encrypted with a non-extractable AES-GCM key. Deleting the store destroys the key. */
(function (root) {
  'use strict';
  const DB = 'butler-secrets';
  const STORE = 'kv';

  function open() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  function tx(db, mode, fn) {
    return new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const s = t.objectStore(STORE);
      const r = fn(s);
      t.oncomplete = () => resolve(r && r.result);
      t.onerror = () => reject(t.error);
    });
  }
  async function key(db) {
    let k = await tx(db, 'readonly', (s) => s.get('key'));
    if (!k) {
      k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      await tx(db, 'readwrite', (s) => s.put(k, 'key'));
    }
    return k;
  }

  async function get() {
    const db = await open();
    const blob = await tx(db, 'readonly', (s) => s.get('secrets'));
    if (!blob) return {};
    const k = await key(db);
    try {
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: blob.iv }, k, blob.ct);
      return JSON.parse(new TextDecoder().decode(pt));
    } catch (e) { return {}; }
  }

  async function set(patch) {
    const cur = await get();
    const next = Object.assign({}, cur, patch);
    for (const k of Object.keys(next)) if (next[k] === '' || next[k] == null) delete next[k];
    const db = await open();
    const k = await key(db);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(JSON.stringify(next)));
    await tx(db, 'readwrite', (s) => s.put({ iv, ct }, 'secrets'));
    return next;
  }

  async function wipe() {
    const db = await open();
    await tx(db, 'readwrite', (s) => s.clear()); // drops the key too
  }

  root.ButlerSecrets = { get, set, wipe };
})(typeof globalThis !== 'undefined' ? globalThis : this);
