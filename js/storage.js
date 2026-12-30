/**
 * Shared persistence layer for REAL$HIT.
 * Uses localStorage for structured JSON config + visitor counter fallback,
 * and IndexedDB for large uploaded media (audio tracks & portrait images).
 */
(function () {
  const CONFIG_KEY = "realshit_site_config_v1";
  const LOCAL_VIEWS_KEY = "realshit_local_views_v1";
  const SESSION_VIEWED_KEY = "realshit_session_counted_v1";
  const PASSCODE_KEY = "realshit_admin_pass_v1";
  const DB_NAME = "realshit_media_db_v1";
  const DB_VERSION = 1;
  const STORE_MEDIA = "media";

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function mergeConfig(base, override) {
    const out = deepClone(base);
    if (!override || typeof override !== "object") return out;
    if (override.site && typeof override.site === "object") {
      out.site = Object.assign({}, out.site, override.site);
    }
    if (override.music && typeof override.music === "object") {
      out.music = Object.assign({}, out.music, override.music);
    }
    if (override.admin && typeof override.admin === "object") {
      out.admin = Object.assign({}, out.admin, override.admin);
    }
    if (Array.isArray(override.categories)) {
      out.categories = override.categories;
    }
    return out;
  }

  function loadConfig() {
    const base = window.DEFAULT_SITE_DATA || {};
    try {
      const raw = localStorage.getItem(CONFIG_KEY);
      if (!raw) return deepClone(base);
      const parsed = JSON.parse(raw);
      return mergeConfig(base, parsed);
    } catch (e) {
      return deepClone(base);
    }
  }

  function saveConfig(config) {
    try {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : "Storage quota exceeded." };
    }
    if (window.RealshitSupabase && window.RealshitSupabase.saveRemoteConfig) {
      window.RealshitSupabase.saveRemoteConfig(config).catch(() => {});
    }
    return { ok: true };
  }

  async function saveConfigAsync(config) {
    try {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : "Storage quota exceeded." };
    }
    if (window.RealshitSupabase && window.RealshitSupabase.saveRemoteConfig) {
      const remoteRes = await window.RealshitSupabase.saveRemoteConfig(config);
      return remoteRes.ok ? { ok: true, remote: true } : { ok: true, remote: false, remoteError: remoteRes.error };
    }
    return { ok: true, remote: false };
  }

  async function loadRemoteConfig() {
    if (!window.RealshitSupabase || !window.RealshitSupabase.fetchRemoteConfig) return null;
    const remote = await window.RealshitSupabase.fetchRemoteConfig();
    if (!remote || typeof remote !== "object") return null;
    const merged = mergeConfig(window.DEFAULT_SITE_DATA || {}, remote);
    try {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(merged));
    } catch (e) {
      // ignore
    }
    return merged;
  }

  function resetConfig() {
    try {
      localStorage.removeItem(CONFIG_KEY);
    } catch (e) {
      // ignore
    }
    return deepClone(window.DEFAULT_SITE_DATA || {});
  }

  // IndexedDB helpers for audio tracks and large images
  let dbPromise = null;
  function openMediaDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) {
        reject(new Error("IndexedDB unavailable"));
        return;
      }
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_MEDIA)) {
            db.createObjectStore(STORE_MEDIA);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error("IndexedDB error"));
      } catch (err) {
        reject(err);
      }
    });
    return dbPromise;
  }

  async function saveMediaBlob(id, blob, meta = {}) {
    const db = await openMediaDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA, "readwrite");
      const store = tx.objectStore(STORE_MEDIA);
      store.put({ blob, meta, savedAt: Date.now() }, id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error || new Error("Failed to save media"));
    });
  }

  async function getMediaRecord(id) {
    if (!id) return null;
    try {
      const db = await openMediaDB();
      return new Promise((resolve) => {
        const tx = db.transaction(STORE_MEDIA, "readonly");
        const store = tx.objectStore(STORE_MEDIA);
        const req = store.get(id);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch (e) {
      return null;
    }
  }

  async function deleteMediaRecord(id) {
    if (!id) return false;
    try {
      const db = await openMediaDB();
      return new Promise((resolve) => {
        const tx = db.transaction(STORE_MEDIA, "readwrite");
        const store = tx.objectStore(STORE_MEDIA);
        store.delete(id);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      });
    } catch (e) {
      return false;
    }
  }

  // SHA-256 helper with simple fallback when crypto.subtle is unavailable (e.g. insecure origin)
  async function hashString(text) {
    const str = String(text || "");
    if (window.crypto && window.crypto.subtle && window.TextEncoder) {
      try {
        const data = new TextEncoder().encode(str);
        const buf = await window.crypto.subtle.digest("SHA-256", data);
        return Array.from(new Uint8Array(buf))
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("");
      } catch (e) {
        // fallback below
      }
    }
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return "fnv-" + (h >>> 0).toString(16);
  }

  async function getDefaultPasscode() {
    return (window.DEFAULT_SITE_DATA && window.DEFAULT_SITE_DATA.admin && window.DEFAULT_SITE_DATA.admin.defaultPlaintextHint) || "REALSHIT2026";
  }

  async function verifyPasscode(input) {
    const trimmed = String(input || "");
    if (!trimmed) return false;
    let storedHash = null;
    try {
      storedHash = localStorage.getItem(PASSCODE_KEY);
    } catch (e) {
      storedHash = null;
    }
    const candidateHash = await hashString(trimmed);
    if (storedHash) {
      return candidateHash === storedHash;
    }
    const defaultCode = await getDefaultPasscode();
    return trimmed === defaultCode;
  }

  async function setPasscode(newPasscode) {
    const trimmed = String(newPasscode || "").trim();
    if (trimmed.length < 4) {
      return { ok: false, error: "Passcode must be at least 4 characters." };
    }
    const hash = await hashString(trimmed);
    try {
      localStorage.setItem(PASSCODE_KEY, hash);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: "Could not save passcode." };
    }
  }

  function hasCustomPasscode() {
    try {
      return Boolean(localStorage.getItem(PASSCODE_KEY));
    } catch (e) {
      return false;
    }
  }

  function resetPasscode() {
    try {
      localStorage.removeItem(PASSCODE_KEY);
    } catch (e) {
      // ignore
    }
  }

  // Visitor counter (local persistent + optional shared remote counter API with graceful fallback)
  async function incrementAndGetViews(config) {
    const site = (config && config.site) || {};
    const base = Math.max(0, Number(site.visitorBaseCount) || 0);
    let alreadyCounted = false;
    try {
      alreadyCounted = sessionStorage.getItem(SESSION_VIEWED_KEY) === "1";
    } catch (e) {
      alreadyCounted = false;
    }

    let localCount = base;
    try {
      const saved = localStorage.getItem(LOCAL_VIEWS_KEY);
      if (saved !== null) {
        localCount = Math.max(base, Number(saved) || 0);
      }
      if (!alreadyCounted) {
        localCount += 1;
        localStorage.setItem(LOCAL_VIEWS_KEY, String(localCount));
        try {
          sessionStorage.setItem(SESSION_VIEWED_KEY, "1");
        } catch (e) {
          // ignore
        }
      }
    } catch (e) {
      // ignore
    }

    // Try shared global counter API when deployed on a live domain (skip localhost so testing won't inflate live counts)
    const isHttp = location.protocol === "http:" || location.protocol === "https:";
    const isLocalHost = location.hostname === "localhost" || location.hostname === "127.0.0.1" || location.hostname === "";
    if (site.useRemoteCounter && isHttp && !isLocalHost && site.counterNamespace) {
      const ns = encodeURIComponent(String(site.counterNamespace).replace(/[^a-zA-Z0-9_-]/g, "-"));
      const action = alreadyCounted ? "get" : "up";
      const url = action === "up"
        ? `https://api.counterapi.dev/v1/${ns}/visits/up`
        : `https://api.counterapi.dev/v1/${ns}/visits`;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3200);
        const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
        clearTimeout(timer);
        if (res.ok) {
          const data = await res.json();
          const remoteVal = Number(data && (data.count ?? data.value));
          if (Number.isFinite(remoteVal) && remoteVal >= 0) {
            const realCount = base + remoteVal;
            try {
              localStorage.setItem(LOCAL_VIEWS_KEY, String(realCount));
            } catch (e) {
              // ignore
            }
            return { count: realCount, source: "remote" };
          }
        }
      } catch (e) {
        // seamlessly fall back to local counter
      }
    }

    return { count: localCount, source: "local" };
  }

  function setLocalViewCount(value) {
    const num = Math.max(0, Math.floor(Number(value) || 0));
    try {
      localStorage.setItem(LOCAL_VIEWS_KEY, String(num));
    } catch (e) {
      // ignore
    }
    return num;
  }

  function getLocalViewCount(config) {
    const base = Math.max(0, Number(config && config.site && config.site.visitorBaseCount) || 0);
    try {
      const saved = localStorage.getItem(LOCAL_VIEWS_KEY);
      if (saved !== null) return Math.max(base, Number(saved) || 0);
    } catch (e) {
      // ignore
    }
    return base;
  }

  function generateId(prefix = "id") {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  window.RealshitStore = {
    loadConfig,
    loadRemoteConfig,
    saveConfig,
    saveConfigAsync,
    resetConfig,
    saveMediaBlob,
    getMediaRecord,
    deleteMediaRecord,
    verifyPasscode,
    setPasscode,
    hasCustomPasscode,
    resetPasscode,
    getDefaultPasscode,
    incrementAndGetViews,
    setLocalViewCount,
    getLocalViewCount,
    generateId,
    deepClone
  };
})();
