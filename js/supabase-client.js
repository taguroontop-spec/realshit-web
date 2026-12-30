/**
 * Lightweight Supabase REST + Storage client for REAL$HIT.
 * Uses native fetch so no external SDK bundle is required.
 */
(function () {
  const SUPABASE_URL = "https://bxbfdatuuwhgptpmuvkn.supabase.co";
  const SUPABASE_KEY = "sb_publishable_e0TigT1viZD-ytId2euLpg_J1tY_lxg";
  const TABLE = "site_config";
  const ROW_ID = "main";
  const BUCKET = "media";

  function headers(extra = {}) {
    return Object.assign(
      {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`
      },
      extra
    );
  }

  async function fetchRemoteConfig() {
    try {
      const url = `${SUPABASE_URL}/rest/v1/${TABLE}?id=eq.${encodeURIComponent(ROW_ID)}&select=data`;
      const res = await fetch(url, {
        method: "GET",
        headers: headers({ Accept: "application/json" }),
        cache: "no-store"
      });
      if (!res.ok) return null;
      const rows = await res.json();
      if (Array.isArray(rows) && rows.length > 0 && rows[0] && rows[0].data) {
        return rows[0].data;
      }
      return null;
    } catch (e) {
      return null;
    }
  }

  async function saveRemoteConfig(config) {
    try {
      const url = `${SUPABASE_URL}/rest/v1/${TABLE}?on_conflict=id`;
      const res = await fetch(url, {
        method: "POST",
        headers: headers({
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates,return=minimal"
        }),
        body: JSON.stringify({
          id: ROW_ID,
          data: config,
          updated_at: new Date().toISOString()
        })
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        return { ok: false, error: `HTTP ${res.status}: ${text || res.statusText}` };
      }
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : "Network error" };
    }
  }

  function sanitizeFilename(name) {
    const clean = String(name || "file")
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "");
    return clean || "file";
  }

  async function uploadMedia(file, folder = "uploads") {
    try {
      const extMatch = String(file.name || "").match(/\.[a-zA-Z0-9]+$/);
      const ext = extMatch ? extMatch[0].toLowerCase() : "";
      const base = sanitizeFilename(String(file.name || "file").replace(/\.[^.]+$/, ""));
      const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${base}${ext}`;
      const uploadUrl = `${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`;

      const res = await fetch(uploadUrl, {
        method: "POST",
        headers: headers({
          "Content-Type": file.type || "application/octet-stream",
          "x-upsert": "true"
        }),
        body: file
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        return { ok: false, error: `Upload failed (${res.status}): ${text || res.statusText}` };
      }

      const publicUrl = `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${path}`;
      return { ok: true, url: publicUrl, path };
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : "Upload error" };
    }
  }

  window.RealshitSupabase = {
    url: SUPABASE_URL,
    bucket: BUCKET,
    fetchRemoteConfig,
    saveRemoteConfig,
    uploadMedia
  };
})();
