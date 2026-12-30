/**
 * Admin / Editor console logic for REAL$HIT.
 * Manages background music (IndexedDB upload or URL), categories & member boxes,
 * photo uploads, visitor counter settings, passcode, and export/import.
 */
(function () {
  const store = window.RealshitStore;
  const AUTH_SESSION_KEY = "realshit_admin_unlocked_v1";

  let config = store.loadConfig();
  let previewObjectUrl = null;
  let pendingRemoveMemberPhoto = false;

  const $ = (id) => document.getElementById(id);

  function showToast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => t.classList.remove("show"), 2600);
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // --- Authentication Gate ---
  function setUnlocked(unlocked) {
    $("admin-login-screen").style.display = unlocked ? "none" : "flex";
    $("admin-shell").style.display = unlocked ? "block" : "none";
    try {
      if (unlocked) sessionStorage.setItem(AUTH_SESSION_KEY, "1");
      else sessionStorage.removeItem(AUTH_SESSION_KEY);
    } catch (e) {
      // ignore
    }
    if (unlocked) initConsoleData();
  }

  $("login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const val = $("login-passcode").value;
    const ok = await store.verifyPasscode(val);
    if (!ok) {
      $("login-error").textContent = "Incorrect passcode. Access denied.";
      return;
    }
    $("login-error").textContent = "";
    $("login-passcode").value = "";
    setUnlocked(true);
  });

  $("logout-btn").addEventListener("click", () => setUnlocked(false));

  // --- Tab Switching ---
  document.querySelectorAll(".admin-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab;
      document.querySelectorAll(".admin-tab").forEach((b) => b.classList.toggle("active", b === btn));
      document.querySelectorAll(".admin-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${target}`));
    });
  });

  // --- Init Form Values ---
  async function initConsoleData() {
    config = store.loadConfig();
    populateMusicTab();
    renderCategories();
    populateSiteTab();
  }

  // --- Background Music Playlist Management (Max 5 Tracks) ---
  const MAX_TRACKS = 5;

  function ensurePlaylistTracks() {
    config.music = config.music || {};
    if (Array.isArray(config.music.tracks) && config.music.tracks.length > 0) {
      return config.music.tracks;
    }
    if (Array.isArray(config.music.playlist) && config.music.playlist.length > 0) {
      config.music.tracks = config.music.playlist.map((url, idx) => ({
        id: `bundled-${idx + 1}`,
        title: `Track ${idx + 1}`,
        sourceType: "url",
        url,
        uploadId: ""
      }));
      return config.music.tracks;
    }
    // Always seed with the bundled site tracks if empty
    config.music.tracks = [
      { id: "bundled-1", title: "Track 1", sourceType: "url", url: "assets/track1.mp3", uploadId: "" },
      { id: "bundled-2", title: "Track 2", sourceType: "url", url: "assets/track2.mp3", uploadId: "" }
    ];
    config.music.playlist = ["assets/track1.mp3", "assets/track2.mp3"];
    return config.music.tracks;
  }

  function syncLegacyPlaylistField() {
    const tracks = ensurePlaylistTracks();
    config.music.playlist = tracks.filter((t) => t.sourceType === "url" && t.url).map((t) => t.url);
    if (tracks.length > 0) {
      config.music.sourceType = tracks[0].sourceType;
      config.music.url = tracks[0].url || "";
      config.music.uploadId = tracks[0].uploadId || "";
    } else {
      config.music.sourceType = "none";
      config.music.url = "";
      config.music.uploadId = "";
    }
  }

  async function renderPlaylistList() {
    const listEl = $("admin-playlist-list");
    const countEl = $("playlist-count");
    if (!listEl) return;
    const tracks = ensurePlaylistTracks();
    if (countEl) countEl.textContent = String(tracks.length);

    listEl.innerHTML = "";
    if (!tracks.length) {
      listEl.innerHTML = `<div style="font-family:var(--font-mono);font-size:0.74rem;color:var(--ink-dim);padding:12px;border:1px solid var(--border-hair);">No tracks yet. Add up to ${MAX_TRACKS} tracks below.</div>`;
      return;
    }

    tracks.forEach((track, idx) => {
      const row = document.createElement("div");
      row.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 14px;border:1px solid rgba(255,255,255,0.22);background:#050505;";
      const srcHint = track.sourceType === "upload" ? "Uploaded file (Browser)" : track.url;
      row.innerHTML = `
        <div style="min-width:0;flex:1;">
          <div style="font-family:var(--font-display);font-size:0.86rem;letter-spacing:0.12em;text-transform:uppercase;color:#fff;">
            ${escapeHtml(track.title || `Track ${idx + 1}`)}
          </div>
          <div style="font-family:var(--font-mono);font-size:0.66rem;color:var(--ink-dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
            ${escapeHtml(srcHint)}
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-shrink:0;">
          <button class="btn btn-sm" data-action="preview" type="button">Preview</button>
          <button class="btn btn-danger btn-sm" data-action="remove" type="button">Remove</button>
        </div>
      `;

      row.querySelector('[data-action="preview"]').addEventListener("click", async () => {
        const audioEl = $("admin-audio-preview");
        if (previewObjectUrl) {
          URL.revokeObjectURL(previewObjectUrl);
          previewObjectUrl = null;
        }
        if (track.sourceType === "upload" && track.uploadId) {
          const rec = await store.getMediaRecord(track.uploadId);
          if (rec && rec.blob) {
            previewObjectUrl = URL.createObjectURL(rec.blob);
            audioEl.src = previewObjectUrl;
            audioEl.play().catch(() => {});
            showToast(`Previewing ${track.title}`);
          }
        } else if (track.url) {
          audioEl.src = track.url;
          audioEl.play().catch(() => {});
          showToast(`Previewing ${track.title}`);
        }
      });

      row.querySelector('[data-action="remove"]').addEventListener("click", async () => {
        if (track.uploadId) await store.deleteMediaRecord(track.uploadId);
        tracks.splice(idx, 1);
        syncLegacyPlaylistField();
        store.saveConfig(config);
        renderPlaylistList();
        showToast("Track removed from playlist");
      });

      listEl.appendChild(row);
    });
  }

  async function populateMusicTab() {
    const m = config.music || {};
    const tracks = ensurePlaylistTracks();
    $("music-title").value = (!m.title || m.title === "NO TRACK SET" || m.title === "TRACK 01") ? "Soundtrip Ya" : m.title;
    $("music-enabled").checked = m.enabled !== false;
    $("music-loop").checked = m.loop !== false;
    $("music-autoplay").checked = m.autoplayOnInteract !== false;
    $("music-url").value = "";

    const volPct = Math.round(Math.min(1, Math.max(0, Number(m.volume ?? 0.45))) * 100);
    $("music-volume").value = String(volPct);
    $("music-volume-pct").textContent = `${volPct}%`;

    const audioEl = $("admin-audio-preview");
    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl);
      previewObjectUrl = null;
    }

    if (tracks.length > 0 && tracks[0].sourceType === "url" && tracks[0].url) {
      audioEl.src = tracks[0].url;
      audioEl.volume = volPct / 100;
    }
    $("music-current-source").textContent = `${tracks.length} / ${MAX_TRACKS} tracks loaded (randomized on every visit)`;
    await renderPlaylistList();
  }

  $("music-volume").addEventListener("input", () => {
    const pct = Number($("music-volume").value) || 0;
    $("music-volume-pct").textContent = `${pct}%`;
    $("admin-audio-preview").volume = pct / 100;
  });

  $("save-music-btn").addEventListener("click", async () => {
    const fileInput = $("music-file");
    const file = fileInput.files && fileInput.files[0];
    const urlVal = $("music-url").value.trim();
    const tracks = ensurePlaylistTracks();

    config.music = config.music || {};
    config.music.enabled = $("music-enabled").checked;
    config.music.loop = $("music-loop").checked;
    config.music.autoplayOnInteract = $("music-autoplay").checked;
    config.music.volume = (Number($("music-volume").value) || 0) / 100;
    config.music.title = $("music-title").value.trim() || "Soundtrip Ya";

    if (file || urlVal) {
      if (tracks.length >= MAX_TRACKS) {
        showToast(`Maximum of ${MAX_TRACKS} tracks reached. Remove one first.`);
        return;
      }
      if (file) {
        if (window.RealshitSupabase && window.RealshitSupabase.uploadMedia) {
          showToast("Uploading audio to Supabase...");
          const up = await window.RealshitSupabase.uploadMedia(file, "audio");
          if (up.ok) {
            tracks.push({
              id: store.generateId("audio"),
              title: file.name.replace(/\.[^.]+$/, ""),
              sourceType: "url",
              url: up.url,
              uploadId: ""
            });
            fileInput.value = "";
          } else {
            showToast("Supabase upload failed — check bucket 'media' is Public");
            return;
          }
        } else {
          try {
            const uploadId = store.generateId("audio");
            await store.saveMediaBlob(uploadId, file, { name: file.name, type: file.type });
            tracks.push({
              id: uploadId,
              title: file.name.replace(/\.[^.]+$/, ""),
              sourceType: "upload",
              url: "",
              uploadId
            });
            fileInput.value = "";
          } catch (err) {
            showToast("Audio upload failed (storage blocked or full)");
            return;
          }
        }
      } else if (urlVal) {
        const cleanName = urlVal.split("/").pop().split("?")[0].replace(/\.[^.]+$/, "") || `Track ${tracks.length + 1}`;
        tracks.push({
          id: store.generateId("url"),
          title: cleanName,
          sourceType: "url",
          url: urlVal,
          uploadId: ""
        });
        $("music-url").value = "";
      }
    }

    syncLegacyPlaylistField();
    const res = store.saveConfig(config);
    if (!res.ok) {
      showToast("Save error: " + res.error);
      return;
    }
    await populateMusicTab();
    showToast("Background music saved");
  });

  $("clear-music-btn").addEventListener("click", async () => {
    if (!confirm("Remove all tracks from the background music playlist?")) return;
    const tracks = ensurePlaylistTracks();
    for (const t of tracks) {
      if (t.uploadId) await store.deleteMediaRecord(t.uploadId);
    }
    config.music.tracks = [];
    config.music.playlist = [];
    config.music.enabled = false;
    config.music.sourceType = "none";
    config.music.url = "";
    config.music.uploadId = "";
    store.saveConfig(config);
    await populateMusicTab();
    showToast("All tracks removed");
  });

  // --- Categories & Members CRUD ---
  async function renderCategories() {
    const container = $("admin-categories-container");
    container.innerHTML = "";
    const categories = Array.isArray(config.categories) ? config.categories : [];

    for (let catIdx = 0; catIdx < categories.length; catIdx++) {
      const cat = categories[catIdx];
      const members = Array.isArray(cat.members) ? cat.members : [];
      const block = document.createElement("div");
      block.className = "admin-cat-block";

      block.innerHTML = `
        <div class="admin-cat-head">
          <div>
            <div class="admin-cat-title">${escapeHtml(cat.title || "CATEGORY")}</div>
            <div style="font-family: var(--font-mono); font-size: 0.68rem; color: var(--ink-dim); margin-top: 3px;">
              ${members.length} members &bull; ${cat.columns || 6} columns desktop
            </div>
          </div>
          <div style="display: flex; flex-wrap: wrap; gap: 8px;">
            <button class="btn btn-primary btn-sm" data-action="add-member" type="button">+ Add Member</button>
            <button class="btn btn-subtle btn-sm" data-action="rename-cat" type="button">Rename</button>
            <button class="btn btn-danger btn-sm" data-action="delete-cat" type="button">Delete</button>
          </div>
        </div>
        <div class="admin-members-list"></div>
      `;

      block.querySelector('[data-action="add-member"]').addEventListener("click", () => {
        openMemberEditModal(cat.id, null);
      });

      block.querySelector('[data-action="rename-cat"]').addEventListener("click", () => {
        const nextTitle = prompt("Category title:", cat.title || "");
        if (!nextTitle || !nextTitle.trim()) return;
        const nextSub = prompt("Subtitle (optional):", cat.subtitle || "");
        cat.title = nextTitle.trim().toUpperCase();
        cat.subtitle = nextSub !== null ? nextSub.trim() : cat.subtitle;
        store.saveConfig(config);
        renderCategories();
        showToast("Category updated");
      });

      block.querySelector('[data-action="delete-cat"]').addEventListener("click", () => {
        if (!confirm(`Delete category "${cat.title}" and all ${members.length} members inside?`)) return;
        config.categories.splice(catIdx, 1);
        store.saveConfig(config);
        renderCategories();
        showToast("Category deleted");
      });

      const list = block.querySelector(".admin-members-list");
      members.forEach((member, mIdx) => {
        const item = document.createElement("div");
        item.className = "admin-member-item";
        item.innerHTML = `
          <div class="admin-member-top">
            <div class="admin-member-thumb-slot"></div>
            <div class="admin-member-meta">
              <div class="admin-member-name">${escapeHtml(member.name || "NAME")}</div>
              <div class="admin-member-alias">${escapeHtml(member.alias || "Member")}</div>
            </div>
          </div>
          <div class="admin-member-actions">
            <button class="btn btn-sm" data-action="edit" type="button" style="flex:1">Edit</button>
            <button class="btn btn-subtle btn-sm" data-action="move-up" type="button" title="Move left">&larr;</button>
            <button class="btn btn-subtle btn-sm" data-action="move-down" type="button" title="Move right">&rarr;</button>
            <button class="btn btn-danger btn-sm" data-action="del" type="button">&times;</button>
          </div>
        `;

        const slot = item.querySelector(".admin-member-thumb-slot");
        if (member.image) {
          slot.innerHTML = `<img class="admin-member-thumb" src="${escapeHtml(member.image)}" alt="" />`;
        } else if (member.imageId) {
          slot.innerHTML = `<div class="admin-member-thumb">...</div>`;
          store.getMediaRecord(member.imageId).then((rec) => {
            if (rec && rec.blob) {
              const url = URL.createObjectURL(rec.blob);
              slot.innerHTML = `<img class="admin-member-thumb" src="${url}" alt="" />`;
            } else {
              slot.innerHTML = `<div class="admin-member-thumb">NO IMG</div>`;
            }
          });
        } else {
          slot.innerHTML = `<div class="admin-member-thumb">NO IMG</div>`;
        }

        item.querySelector('[data-action="edit"]').addEventListener("click", () => {
          openMemberEditModal(cat.id, member.id);
        });
        item.querySelector('[data-action="move-up"]').addEventListener("click", () => {
          if (mIdx === 0) return;
          const tmp = cat.members[mIdx - 1];
          cat.members[mIdx - 1] = cat.members[mIdx];
          cat.members[mIdx] = tmp;
          store.saveConfig(config);
          renderCategories();
        });
        item.querySelector('[data-action="move-down"]').addEventListener("click", () => {
          if (mIdx >= cat.members.length - 1) return;
          const tmp = cat.members[mIdx + 1];
          cat.members[mIdx + 1] = cat.members[mIdx];
          cat.members[mIdx] = tmp;
          store.saveConfig(config);
          renderCategories();
        });
        item.querySelector('[data-action="del"]').addEventListener("click", async () => {
          if (!confirm(`Remove "${member.name}"?`)) return;
          if (member.imageId) await store.deleteMediaRecord(member.imageId);
          cat.members.splice(mIdx, 1);
          store.saveConfig(config);
          renderCategories();
          showToast("Member removed");
        });

        list.appendChild(item);
      });

      container.appendChild(block);
    }
  }

  $("add-cat-btn").addEventListener("click", () => {
    const title = $("new-cat-title").value.trim();
    if (!title) {
      showToast("Enter a category name");
      return;
    }
    const subtitle = $("new-cat-subtitle").value.trim();
    const cols = Number($("new-cat-cols").value) || 6;
    const id = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || store.generateId("cat");
    config.categories.push({ id, title: title.toUpperCase(), subtitle, columns: cols, members: [] });
    store.saveConfig(config);
    $("new-cat-title").value = "";
    $("new-cat-subtitle").value = "";
    renderCategories();
    showToast("Category added");
  });

  // Member Edit Modal
  function openMemberEditModal(catId, memberId) {
    const cat = config.categories.find((c) => c.id === catId);
    if (!cat) return;
    const member = memberId ? cat.members.find((m) => m.id === memberId) : null;
    pendingRemoveMemberPhoto = false;

    $("medit-heading").textContent = member ? "Edit Member" : `Add Member — ${cat.title}`;
    $("medit-cat-id").value = catId;
    $("medit-member-id").value = memberId || "";
    $("medit-name").value = member ? member.name || "" : "";
    $("medit-alias").value = member ? member.alias || "" : "";
    $("medit-bio").value = member ? member.bio || "" : "";
    const socials = (member && member.socials) || {};
    const legacy = member && typeof member.social === "string" ? member.social.trim() : "";
    const lowerLegacy = legacy.toLowerCase();
    $("medit-youtube").value = socials.youtube || (lowerLegacy.includes("youtube.com") || lowerLegacy.includes("youtu.be") ? legacy : "");
    $("medit-discord").value = socials.discord || (lowerLegacy.includes("discord.gg") || lowerLegacy.includes("discord.com") ? legacy : "");
    $("medit-instagram").value = socials.instagram || (lowerLegacy.includes("instagram.com") ? legacy : "");
    $("medit-facebook").value = socials.facebook || (lowerLegacy.includes("facebook.com") || lowerLegacy.includes("fb.com") || lowerLegacy.includes("fb.me") ? legacy : "");
    $("medit-img-url").value = member ? member.image || "" : "";
    $("medit-img-file").value = "";
    $("medit-img-status").textContent = member && member.imageId
      ? "Uploaded photo saved in browser storage."
      : member && member.image
        ? "Using photo URL."
        : "No photo set (monochrome silhouette placeholder shown).";

    const modal = $("member-edit-modal");
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
  }

  function closeMemberEditModal() {
    const modal = $("member-edit-modal");
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
  }

  $("medit-close").addEventListener("click", closeMemberEditModal);

  $("medit-clear-photo").addEventListener("click", () => {
    pendingRemoveMemberPhoto = true;
    $("medit-img-url").value = "";
    $("medit-img-file").value = "";
    $("medit-img-status").textContent = "Photo will be removed when saved.";
  });

  $("medit-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const catId = $("medit-cat-id").value;
    const memberId = $("medit-member-id").value;
    const cat = config.categories.find((c) => c.id === catId);
    if (!cat) return;

    let member = memberId ? cat.members.find((m) => m.id === memberId) : null;
    if (!member) {
      member = { id: store.generateId("m"), name: "", alias: "", bio: "", image: "", imageId: "", social: "" };
      cat.members.push(member);
    }

    member.name = $("medit-name").value.trim() || "NAME";
    member.alias = $("medit-alias").value.trim();
    member.bio = $("medit-bio").value.trim();
    member.socials = {
      youtube: $("medit-youtube").value.trim(),
      discord: $("medit-discord").value.trim(),
      instagram: $("medit-instagram").value.trim(),
      facebook: $("medit-facebook").value.trim()
    };
    // Clear legacy single field once saved via platform fields
    member.social = "";

    if (pendingRemoveMemberPhoto) {
      if (member.imageId) await store.deleteMediaRecord(member.imageId);
      member.imageId = "";
      member.image = "";
    }

    const imgFile = $("medit-img-file").files && $("medit-img-file").files[0];
    if (imgFile) {
      if (window.RealshitSupabase && window.RealshitSupabase.uploadMedia) {
        showToast("Uploading photo to Supabase...");
        const up = await window.RealshitSupabase.uploadMedia(imgFile, "members");
        if (up.ok) {
          if (member.imageId) {
            await store.deleteMediaRecord(member.imageId);
            member.imageId = "";
          }
          member.image = up.url;
        } else {
          showToast("Supabase photo upload failed — check bucket 'media'");
          return;
        }
      } else {
        try {
          const newImgId = store.generateId("img");
          await store.saveMediaBlob(newImgId, imgFile, { name: imgFile.name, type: imgFile.type });
          if (member.imageId) await store.deleteMediaRecord(member.imageId);
          member.imageId = newImgId;
          member.image = "";
        } catch (err) {
          showToast("Image upload failed");
          return;
        }
      }
    } else if ($("medit-img-url").value.trim()) {
      if (member.imageId) {
        await store.deleteMediaRecord(member.imageId);
        member.imageId = "";
      }
      member.image = $("medit-img-url").value.trim();
    }

    store.saveConfig(config);
    closeMemberEditModal();
    renderCategories();
    showToast("Member saved");
  });

  // --- Site & Visitor Counter Settings ---
  function populateSiteTab() {
    const s = config.site || {};
    $("site-brand").value = s.brandName || "REAL$HIT";
    $("site-subtitle").value = (s.subtitle && s.subtitle !== "COLLECTIVE // EST. UNDERGROUND") ? s.subtitle : ".GG/REAL$HIT";
    $("site-hero-tagline").value = (s.heroTagline && s.heroTagline !== "The dark remembers every name.") ? s.heroTagline : "MGA FEELING MAFIA";
    $("site-hero-motto").value = (s.heroMotto && s.heroMotto !== "SILENCE / SHADOW / NO MERCY") ? s.heroMotto : "WXRLDWIDE ENEMY";
    $("site-footer").value = s.footerNote || "";
    $("site-counter-ns").value = s.counterNamespace || "realshit-collective-main-v1";
    $("site-base-count").value = String(s.visitorBaseCount ?? 0);
    $("site-local-count").value = String(store.getLocalViewCount(config));
    $("site-show-counter").checked = s.showVisitorCounter !== false;
    $("site-remote-counter").checked = s.useRemoteCounter !== false;
    $("site-enter-gate").checked = Boolean(s.enterGateEnabled);
  }

  $("save-site-btn").addEventListener("click", () => {
    config.site = Object.assign({}, config.site, {
      brandName: $("site-brand").value.trim() || "REAL$HIT",
      subtitle: $("site-subtitle").value.trim(),
      heroTagline: $("site-hero-tagline").value.trim(),
      heroMotto: $("site-hero-motto").value.trim(),
      footerNote: $("site-footer").value.trim() || "REAL$HIT ARCHIVE",
      counterNamespace: $("site-counter-ns").value.trim() || "realshit-collective-main-v1",
      visitorBaseCount: Math.max(0, Math.floor(Number($("site-base-count").value) || 0)),
      showVisitorCounter: $("site-show-counter").checked,
      useRemoteCounter: $("site-remote-counter").checked,
      enterGateEnabled: $("site-enter-gate").checked
    });
    store.setLocalViewCount($("site-local-count").value);
    store.saveConfig(config);
    showToast("Site settings saved");
  });

  // --- Export / Import / Security ---
  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  $("export-json-btn").addEventListener("click", () => {
    downloadFile("realshit-backup.json", JSON.stringify(config, null, 2), "application/json");
    showToast("Backup JSON downloaded");
  });

  $("export-datajs-btn").addEventListener("click", () => {
    const exported = store.deepClone(config);
    const content = `/**\n * Exported REAL$HIT site configuration.\n * Replace d:/REALSHIT_web/js/data.js with this file before deploying.\n */\nwindow.DEFAULT_SITE_DATA = ${JSON.stringify(exported, null, 2)};\n`;
    downloadFile("data.js", content, "application/javascript");
    showToast("Deployable data.js downloaded");
  });

  $("import-json-input").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || typeof parsed !== "object") throw new Error("Invalid JSON");
        store.saveConfig(parsed);
        initConsoleData();
        showToast("Backup imported");
      } catch (err) {
        showToast("Invalid backup JSON file");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  });

  $("reset-all-btn").addEventListener("click", () => {
    if (!confirm("Reset categories, members, and settings back to the default sketch layout?")) return;
    config = store.resetConfig();
    initConsoleData();
    showToast("Reset to defaults");
  });

  $("change-passcode-btn").addEventListener("click", async () => {
    const p1 = $("new-passcode").value.trim();
    const p2 = $("confirm-passcode").value.trim();
    if (p1 !== p2) {
      showToast("Passcodes do not match");
      return;
    }
    const res = await store.setPasscode(p1);
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    $("new-passcode").value = "";
    $("confirm-passcode").value = "";
    showToast("Editor passcode updated");
  });

  // Restore session unlock if already signed in during this browser tab
  let alreadyUnlocked = false;
  try {
    alreadyUnlocked = sessionStorage.getItem(AUTH_SESSION_KEY) === "1";
  } catch (e) {
    alreadyUnlocked = false;
  }
  setUnlocked(alreadyUnlocked);
})();
