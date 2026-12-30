/**
 * Public view-only runtime for REAL$HIT portfolio.
 * Handles atmospheric ash canvas, eye visitor counter, glowing member roster,
 * dossier modal, and read-only playback of admin-configured background music.
 */
(function () {
  const store = window.RealshitStore;
  let config = store.loadConfig();

  const el = {
    topNav: document.getElementById("top-nav"),
    navBrandName: document.getElementById("nav-brand-name"),
    navBrandYear: document.getElementById("nav-brand-year"),
    navLinks: document.getElementById("nav-links"),
    navEyeMini: document.getElementById("nav-eye-mini"),
    navVisitorCount: document.getElementById("nav-visitor-count"),
    heroTitle: document.getElementById("hero-title"),
    heroSubtitle: document.getElementById("hero-subtitle"),
    heroTagline: document.getElementById("hero-tagline"),
    heroMotto: document.getElementById("hero-motto"),
    visitorWidget: document.getElementById("visitor-eye-widget"),
    visitorCount: document.getElementById("visitor-count"),
    roster: document.getElementById("roster"),
    footerCopy: document.getElementById("footer-copy"),
    enterGate: document.getElementById("enter-gate"),
    enterGateBtn: document.getElementById("enter-gate-btn"),
    gateTitle: document.getElementById("gate-title"),
    gateYear: document.getElementById("gate-year"),
    gateVisitorCount: document.getElementById("gate-visitor-count"),
    siteShell: document.querySelector(".site-shell"),
    bgAudio: document.getElementById("bg-audio"),
    audioPill: document.getElementById("audio-pill"),
    audioLabel: document.getElementById("audio-label"),
    audioMeterFill: document.getElementById("audio-meter-fill"),
    fvWrap: document.getElementById("floating-volume"),
    fvToggle: document.getElementById("fv-toggle"),
    fvIconOn: document.getElementById("fv-icon-on"),
    fvIconOff: document.getElementById("fv-icon-off"),
    fvSlider: document.getElementById("fv-slider"),
    fvPct: document.getElementById("fv-pct"),
    modal: document.getElementById("member-modal"),
    modalClose: document.getElementById("modal-close"),
    modalMedia: document.getElementById("modal-media"),
    modalCategory: document.getElementById("modal-category"),
    modalName: document.getElementById("modal-name"),
    modalAlias: document.getElementById("modal-alias"),
    modalBio: document.getElementById("modal-bio"),
    modalSocials: document.getElementById("modal-socials"),
    modalSocial: document.getElementById("modal-social")
  };

  let currentAudioObjectUrl = null;
  let audioReady = false;
  let userPausedManually = false;

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function silhouetteSvg() {
    return `
      <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true">
        <circle cx="32" cy="23" r="10.5" fill="rgba(255,255,255,0.06)" />
        <path d="M12 56c1.5-11.5 9.8-18.5 20-18.5s18.5 7 20 18.5" fill="rgba(255,255,255,0.04)" />
        <path d="M32 6v5M29.5 8.5h5" opacity="0.55" />
      </svg>
    `;
  }

  function formatCount(n) {
    return Number(n || 0).toLocaleString("en-US");
  }

  function animateCounter(targetVal) {
    const end = Math.max(0, Math.floor(Number(targetVal) || 0));
    const start = Math.max(0, end - Math.min(end, 42));
    const duration = 900;
    const startTime = performance.now();

    function step(now) {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const val = Math.round(start + (end - start) * eased);
      const formatted = formatCount(val);
      if (el.visitorCount) el.visitorCount.textContent = formatted;
      if (el.navVisitorCount) el.navVisitorCount.textContent = formatted;
      if (el.gateVisitorCount) el.gateVisitorCount.textContent = formatted;
      if (progress < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  function formatBrandHtml(text) {
    return escapeHtml(text).replace(/\$/g, '<span class="brand-dollar" aria-label="$">S</span>');
  }

  function applySiteText() {
    const site = config.site || {};
    const brand = site.brandName || "REAL$HIT";
    document.title = brand;
    if (el.navBrandName) el.navBrandName.innerHTML = formatBrandHtml(brand);
    const yearText = site.year === "2026" || !site.year ? "2024" : site.year;
    if (el.navBrandYear) el.navBrandYear.textContent = yearText;
    if (el.gateYear) el.gateYear.textContent = yearText;
    if (el.gateTitle) el.gateTitle.innerHTML = formatBrandHtml(brand);
    if (el.heroTitle) el.heroTitle.innerHTML = formatBrandHtml(brand);
    if (el.heroSubtitle) el.heroSubtitle.textContent = (site.subtitle && site.subtitle !== "COLLECTIVE // EST. UNDERGROUND") ? site.subtitle : ".GG/REAL$HIT";
    if (el.heroTagline) el.heroTagline.textContent = (site.heroTagline && site.heroTagline !== "The dark remembers every name.") ? site.heroTagline : "MGA FEELING MAFIA";
    if (el.heroMotto) el.heroMotto.textContent = (site.heroMotto && site.heroMotto !== "SILENCE / SHADOW / NO MERCY") ? site.heroMotto : "WXRLDWIDE ENEMY";
    if (el.footerCopy) el.footerCopy.textContent = `\u00A9 ${yearText} ${site.footerNote || brand}`;

    if (site.showVisitorCounter === false) {
      if (el.visitorWidget) el.visitorWidget.style.display = "none";
      if (el.navEyeMini) el.navEyeMini.style.display = "none";
    }
  }

  async function initVisitorCounter() {
    if (config.site && config.site.showVisitorCounter === false) return;
    // Show baseline right away so there is zero flash of "0"
    const initial = store.getLocalViewCount(config);
    if (el.visitorCount) el.visitorCount.textContent = formatCount(initial);
    if (el.navVisitorCount) el.navVisitorCount.textContent = formatCount(initial);
    if (el.gateVisitorCount) el.gateVisitorCount.textContent = formatCount(initial);

    const res = await store.incrementAndGetViews(config);
    animateCounter(res.count);
  }

  async function resolveMemberImage(member) {
    if (!member) return "";
    if (member.imageId) {
      const rec = await store.getMediaRecord(member.imageId);
      if (rec && rec.blob) {
        return URL.createObjectURL(rec.blob);
      }
    }
    return member.image || "";
  }

  function renderRoster() {
    const categories = Array.isArray(config.categories) ? config.categories : [];
    el.navLinks.innerHTML = "";
    el.roster.innerHTML = "";

    // Home link with † glyph matching editorial nav style
    const homeA = document.createElement("a");
    homeA.href = "#top";
    homeA.className = "nav-link active";
    homeA.innerHTML = `<span class="nav-cross" aria-hidden="true">&dagger;</span><span>${formatBrandHtml((config.site && config.site.brandName) || "HOME")}</span>`;
    el.navLinks.appendChild(homeA);

    categories.forEach((cat, catIdx) => {
      const safeId = String(cat.id || `cat-${catIdx}`).replace(/[^a-zA-Z0-9_-]/g, "");
      const members = Array.isArray(cat.members) ? cat.members : [];
      const cols = Math.min(8, Math.max(2, Number(cat.columns) || 6));

      // Top nav link with † cross prefix
      const navA = document.createElement("a");
      navA.href = `#${safeId}`;
      navA.className = "nav-link";
      navA.innerHTML = `<span class="nav-cross" aria-hidden="true">&dagger;</span><span>${escapeHtml(cat.title || "SECTION")}</span>`;
      el.navLinks.appendChild(navA);

      // Section element
      const section = document.createElement("section");
      section.id = safeId;
      section.className = "category-section reveal";

      section.innerHTML = `
        <div class="category-header">
          <div class="category-title-group">
            <h2 class="category-title">${escapeHtml(cat.title || "MEMBERS")}</h2>
            ${cat.subtitle ? `<p class="category-subtitle">${escapeHtml(cat.subtitle)}</p>` : ""}
          </div>
        </div>
        <div class="members-grid" style="--cols: ${cols}"></div>
      `;

      const grid = section.querySelector(".members-grid");

      members.forEach((member, mIdx) => {
        const card = document.createElement("article");
        card.className = "member-card";
        card.tabIndex = 0;
        card.setAttribute("role", "button");
        card.setAttribute("aria-label", `View ${member.name || "member"} profile`);

        const idxText = String(mIdx + 1).padStart(2, "0");
        const hasStaticImage = Boolean(member.image);

        card.innerHTML = `
          <div class="member-box">
            <div class="member-sheen" aria-hidden="true"></div>
            ${
              hasStaticImage
                ? `<img class="member-photo" src="${escapeHtml(member.image)}" alt="${escapeHtml(member.name || "Member")}" loading="lazy" />`
                : `<div class="member-placeholder" data-img-id="${escapeHtml(member.imageId || "")}">
                     <span class="member-placeholder-idx">${idxText}</span>
                     ${silhouetteSvg()}
                   </div>`
            }
          </div>
          <div class="member-meta">
            <h3 class="member-name">${escapeHtml(member.name || "NAME")}</h3>
            ${member.alias ? `<span class="member-alias">${escapeHtml(member.alias)}</span>` : ""}
          </div>
        `;

        // If member photo is stored in IndexedDB, hydrate it smoothly
        let hydratedUrl = member.image || "";
        if (member.imageId) {
          resolveMemberImage(member).then((blobUrl) => {
            if (!blobUrl) return;
            hydratedUrl = blobUrl;
            const box = card.querySelector(".member-box");
            const placeholder = box.querySelector(".member-placeholder");
            if (placeholder) {
              const img = document.createElement("img");
              img.className = "member-photo";
              img.src = blobUrl;
              img.alt = member.name || "Member";
              img.loading = "lazy";
              placeholder.replaceWith(img);
            }
          });
        }

        const open = () => openMemberModal(member, cat.title || "MEMBER", hydratedUrl);
        card.addEventListener("click", open);
        card.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            open();
          }
        });

        grid.appendChild(card);
      });

      el.roster.appendChild(section);
    });

    setupScrollReveals();
    setupActiveNavObserver();
  }

  function openMemberModal(member, categoryTitle, imgUrl) {
    el.modalCategory.textContent = categoryTitle;
    el.modalName.textContent = member.name || "NAME";
    el.modalAlias.textContent = member.alias || "";
    el.modalAlias.style.display = member.alias ? "block" : "none";
    el.modalBio.textContent = member.bio || "Member of the Real$hit archive.";

    if (imgUrl) {
      el.modalMedia.innerHTML = `<img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(member.name || "Member")}" />`;
    } else {
      el.modalMedia.innerHTML = `<div class="member-placeholder" style="height:100%">${silhouetteSvg()}</div>`;
    }

    // Render crisp monochrome social logo icons (YouTube, Discord, IG, Facebook)
    const SOCIAL_DEFS = [
      {
        key: "youtube",
        label: "YouTube",
        svg: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31.3 31.3 0 0 0 0 12a31.3 31.3 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31.3 31.3 0 0 0 24 12a31.3 31.3 0 0 0-.5-5.8ZM9.6 15.6V8.4l6.3 3.6-6.3 3.6Z"/></svg>`
      },
      {
        key: "discord",
        label: "Discord",
        svg: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z"/></svg>`
      },
      {
        key: "instagram",
        label: "Instagram",
        svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="2.5" width="19" height="19" rx="5.2"/><circle cx="12" cy="12" r="4.3"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>`
      },
      {
        key: "facebook",
        label: "Facebook",
        svg: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.5 22v-8.8h3l.45-3.45H13.5V7.55c0-1 .28-1.68 1.72-1.68h1.84V2.78A24.5 24.5 0 0 0 14.38 2.6c-2.66 0-4.48 1.62-4.48 4.6v2.55H6.9v3.45h3V22h3.6Z"/></svg>`
      }
    ];

    const socialsObj = Object.assign({}, member.socials || {});
    let legacyOtherUrl = "";

    // Backwards compatibility for old single member.social field
    const legacy = typeof member.social === "string" ? member.social.trim() : "";
    if (legacy && /^https?:\/\//i.test(legacy)) {
      const lower = legacy.toLowerCase();
      if (!socialsObj.youtube && (lower.includes("youtube.com") || lower.includes("youtu.be"))) socialsObj.youtube = legacy;
      else if (!socialsObj.discord && (lower.includes("discord.gg") || lower.includes("discord.com"))) socialsObj.discord = legacy;
      else if (!socialsObj.instagram && lower.includes("instagram.com")) socialsObj.instagram = legacy;
      else if (!socialsObj.facebook && (lower.includes("facebook.com") || lower.includes("fb.com") || lower.includes("fb.me"))) socialsObj.facebook = legacy;
      else legacyOtherUrl = legacy;
    }

    el.modalSocials.innerHTML = "";
    let renderedCount = 0;
    SOCIAL_DEFS.forEach((def) => {
      const rawUrl = typeof socialsObj[def.key] === "string" ? socialsObj[def.key].trim() : "";
      if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return;
      const a = document.createElement("a");
      a.className = "modal-social-icon";
      a.href = rawUrl;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.title = def.label;
      a.setAttribute("aria-label", `${member.name || "Member"} on ${def.label}`);
      a.innerHTML = def.svg;
      el.modalSocials.appendChild(a);
      renderedCount++;
    });

    el.modalSocials.style.display = renderedCount > 0 ? "flex" : "none";

    if (legacyOtherUrl && renderedCount === 0) {
      el.modalSocial.href = legacyOtherUrl;
      el.modalSocial.style.display = "inline-flex";
    } else {
      el.modalSocial.style.display = "none";
    }

    el.modal.classList.add("open");
    el.modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  }

  function closeMemberModal() {
    el.modal.classList.remove("open");
    el.modal.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
  }

  el.modalClose.addEventListener("click", closeMemberModal);
  el.modal.addEventListener("click", (e) => {
    if (e.target === el.modal) closeMemberModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && el.modal.classList.contains("open")) {
      closeMemberModal();
    }
  });

  // Scroll Reveal Observer (with scroll fallback so fast wheel jumps never stay hidden)
  function setupScrollReveals() {
    const items = Array.from(document.querySelectorAll(".reveal"));
    if (!items.length) return;

    const revealIfInView = () => {
      const vh = window.innerHeight || 800;
      items.forEach((item) => {
        if (item.classList.contains("is-visible")) return;
        const rect = item.getBoundingClientRect();
        if (rect.top < vh * 0.96 && rect.bottom > 0) {
          item.classList.add("is-visible");
        }
      });
    };

    if ("IntersectionObserver" in window) {
      const obs = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-visible");
              obs.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.01, rootMargin: "0px 0px 80px 0px" }
      );
      items.forEach((item) => obs.observe(item));
    }

    window.addEventListener("scroll", revealIfInView, { passive: true });
    revealIfInView();
  }

  // Highlight active section link in top nav accurately as user scrolls
  function setupActiveNavObserver() {
    const sections = Array.from(document.querySelectorAll(".category-section"));
    const links = Array.from(document.querySelectorAll(".nav-link"));
    if (!sections.length || !links.length) return;

    function updateActive() {
      const marker = window.innerHeight * 0.34;
      let activeId = "";
      for (let i = 0; i < sections.length; i++) {
        const rect = sections[i].getBoundingClientRect();
        if (rect.top <= marker) {
          activeId = sections[i].id;
        }
      }
      links.forEach((l) => {
        const href = l.getAttribute("href");
        if (!activeId) {
          l.classList.toggle("active", href === "#top");
        } else {
          l.classList.toggle("active", href === `#${activeId}`);
        }
      });
    }

    window.addEventListener("scroll", updateActive, { passive: true });
    window.addEventListener("resize", updateActive, { passive: true });
    updateActive();
  }

  // Sticky top nav styling on scroll
  window.addEventListener(
    "scroll",
    () => {
      el.topNav.classList.toggle("scrolled", window.scrollY > 90);
    },
    { passive: true }
  );

  // --- Read-Only Background Audio Engine + Floating Volume Control ---
  let playlist = [];
  let playlistIndex = 0;

  function updateAudioUi() {
    if (!audioReady) {
      if (el.audioPill) el.audioPill.classList.add("hidden");
      if (el.fvWrap) el.fvWrap.classList.add("hidden");
      return;
    }
    const music = config.music || {};
    const playing = !el.bgAudio.paused && !el.bgAudio.muted && el.bgAudio.volume > 0;
    if (el.audioPill) {
      el.audioPill.classList.remove("hidden");
      el.audioPill.classList.toggle("is-playing", playing);
    }
    if (el.audioLabel) {
      const label = (!music.title || music.title === "NO TRACK SET" || music.title === "TRACK 01")
        ? "Soundtrip Ya"
        : music.title;
      el.audioLabel.textContent = playing ? label : "SOUND OFF";
    }
    if (el.fvWrap) {
      el.fvWrap.classList.remove("hidden");
    }
    if (el.fvIconOn && el.fvIconOff) {
      el.fvIconOn.style.display = playing ? "block" : "none";
      el.fvIconOff.style.display = playing ? "none" : "block";
    }
    const pct = Math.round((el.bgAudio.muted ? 0 : el.bgAudio.volume) * 100);
    if (el.fvSlider && document.activeElement !== el.fvSlider) {
      el.fvSlider.value = String(pct);
    }
    if (el.fvPct) {
      el.fvPct.textContent = `${pct}%`;
    }
  }

  async function initBackgroundAudio() {
    const music = config.music || {};
    if (music.enabled === false) {
      audioReady = false;
      updateAudioUi();
      return;
    }

    playlist = [];
    let src = "";
    if (music.sourceType === "upload" && music.uploadId) {
      const rec = await store.getMediaRecord(music.uploadId);
      if (rec && rec.blob) {
        if (currentAudioObjectUrl) URL.revokeObjectURL(currentAudioObjectUrl);
        currentAudioObjectUrl = URL.createObjectURL(rec.blob);
        src = currentAudioObjectUrl;
      }
    } else if (music.sourceType === "url" && music.url) {
      src = music.url;
      if (Array.isArray(music.playlist) && music.playlist.length > 0) {
        playlist = music.playlist.slice();
      }
    } else {
      // Fallback default bundled tracks
      playlist = ["assets/track1.mp3", "assets/track2.mp3"];
      src = playlist[0];
    }

    if (!src) {
      audioReady = false;
      updateAudioUi();
      return;
    }

    if (!playlist.length) playlist = [src];
    if (playlist.length > 1) {
      // Pick a random starting track on every visit
      playlistIndex = Math.floor(Math.random() * playlist.length);
      src = playlist[playlistIndex];
    } else {
      playlistIndex = 0;
    }

    el.bgAudio.src = src;
    el.bgAudio.loop = playlist.length === 1 && music.loop !== false;
    el.bgAudio.volume = Math.min(1, Math.max(0, Number(music.volume ?? 0.45)));
    audioReady = true;
    updateAudioUi();

    el.bgAudio.addEventListener("play", updateAudioUi);
    el.bgAudio.addEventListener("pause", updateAudioUi);
    el.bgAudio.addEventListener("ended", () => {
      if (playlist.length > 1) {
        playlistIndex = (playlistIndex + 1) % playlist.length;
        el.bgAudio.src = playlist[playlistIndex];
        if (!userPausedManually) {
          el.bgAudio.play().catch(() => {});
        }
      }
      updateAudioUi();
    });
    el.bgAudio.addEventListener("timeupdate", () => {
      if (!el.audioMeterFill || !el.bgAudio.duration) return;
      const pct = Math.min(100, Math.max(0, (el.bgAudio.currentTime / el.bgAudio.duration) * 100));
      el.audioMeterFill.style.width = `${pct.toFixed(1)}%`;
    });

    const tryPlay = () => {
      if (!audioReady || userPausedManually) return;
      el.bgAudio.play().then(updateAudioUi).catch(() => {
        updateAudioUi();
      });
    };

    tryPlay();

    if (music.autoplayOnInteract !== false) {
      const unlock = (evt) => {
        if (evt.target && ((el.audioPill && el.audioPill.contains(evt.target)) || (el.fvWrap && el.fvWrap.contains(evt.target)))) return;
        if (!userPausedManually && el.bgAudio.paused) {
          tryPlay();
        }
        window.removeEventListener("pointerdown", unlock);
        window.removeEventListener("keydown", unlock);
      };
      window.addEventListener("pointerdown", unlock, { passive: true });
      window.addEventListener("keydown", unlock, { passive: true });
    }
  }

  function toggleAudioPlay() {
    if (!audioReady) return;
    if (el.bgAudio.paused || el.bgAudio.muted) {
      userPausedManually = false;
      el.bgAudio.muted = false;
      if (el.bgAudio.volume === 0) el.bgAudio.volume = 0.45;
      el.bgAudio.play().catch(() => {});
    } else {
      userPausedManually = true;
      el.bgAudio.pause();
    }
    updateAudioUi();
  }

  if (el.audioPill) el.audioPill.addEventListener("click", toggleAudioPlay);
  if (el.fvToggle) el.fvToggle.addEventListener("click", toggleAudioPlay);
  if (el.fvSlider) {
    el.fvSlider.addEventListener("input", () => {
      if (!audioReady) return;
      const val = Math.min(100, Math.max(0, Number(el.fvSlider.value) || 0));
      el.bgAudio.volume = val / 100;
      el.bgAudio.muted = val === 0;
      if (el.fvPct) el.fvPct.textContent = `${val}%`;
      if (val > 0 && el.bgAudio.paused && !userPausedManually) {
        el.bgAudio.play().catch(() => {});
      }
      updateAudioUi();
    });
  }

  // Interactive ASCII-Art Full-Screen Landing Page
  const gateEnabled = !(config.site && config.site.enterGateEnabled === false);
  if (gateEnabled && el.enterGate) {
    el.enterGate.classList.remove("hidden");
    if (el.siteShell) el.siteShell.classList.add("awaiting-enter");
    document.body.style.overflow = "hidden";

    const asciiCanvas = document.getElementById("ascii-canvas");
    let gateActive = true;

    if (asciiCanvas) {
      const ctx = asciiCanvas.getContext("2d");
      const CHARS = ".:-=+*#%@MW/\\|";
      const SCRAMBLE = "@#$%&*+=-:/\\|01X";
      let cells = [];
      let w = 0;
      let h = 0;
      let fontSize = 10;
      const mouse = { x: -9999, y: -9999, active: false };

      function buildAscii() {
        w = asciiCanvas.width = window.innerWidth;
        h = asciiCanvas.height = window.innerHeight;

        const off = document.createElement("canvas");
        off.width = w;
        off.height = h;
        const octx = off.getContext("2d");

        const word = "realshit";
        const targetSize = Math.min(w * 0.23, h * 0.44, 300);
        octx.clearRect(0, 0, w, h);
        octx.fillStyle = "#ffffff";
        octx.textAlign = "center";
        octx.textBaseline = "middle";
        octx.font = `900 ${Math.round(targetSize)}px "UnifrakturMaguntia", "Cormorant Garamond", Georgia, serif`;
        octx.fillText(word, w / 2, h / 2);

        const stepX = w < 640 ? 6 : 8;
        const stepY = w < 640 ? 7 : 9;
        fontSize = w < 640 ? 7 : 9;

        const img = octx.getImageData(0, 0, w, h).data;
        cells = [];

        for (let y = 0; y < h; y += stepY) {
          for (let x = 0; x < w; x += stepX) {
            const idx = (y * w + x) * 4;
            const alpha = img[idx + 3];
            if (alpha > 95) {
              const lum = alpha / 255;
              const charIdx = Math.min(CHARS.length - 1, Math.floor(lum * (CHARS.length - 1)));
              cells.push({
                bx: x,
                by: y,
                x: x,
                y: y,
                ch: CHARS[charIdx],
                baseAlpha: 0.22 + lum * 0.38,
                phase: Math.random() * Math.PI * 2
              });
            }
          }
        }
      }

      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(buildAscii);
      }
      buildAscii();
      window.addEventListener("resize", buildAscii, { passive: true });

      el.enterGate.addEventListener("pointermove", (e) => {
        mouse.x = e.clientX;
        mouse.y = e.clientY;
        mouse.active = true;
      }, { passive: true });

      el.enterGate.addEventListener("pointerleave", () => {
        mouse.active = false;
      }, { passive: true });

      let t = 0;
      const radius = 140;
      const AMBIENT_CHARS = ".:+*†";
      let ambient = [];

      function buildAmbient() {
        const count = Math.min(48, Math.floor((w * h) / 28000));
        ambient = Array.from({ length: count }, () => ({
          x: Math.random() * w,
          y: Math.random() * h,
          vy: -(Math.random() * 0.25 + 0.08),
          ch: AMBIENT_CHARS[Math.floor(Math.random() * AMBIENT_CHARS.length)],
          a: Math.random() * 0.2 + 0.06,
          phase: Math.random() * Math.PI * 2
        }));
      }
      buildAmbient();
      window.addEventListener("resize", buildAmbient, { passive: true });

      function renderAscii() {
        if (!gateActive) return;
        t += 0.032;
        ctx.clearRect(0, 0, w, h);

        // Soft ambient floating ASCII/cross dust
        ctx.font = `500 10px "JetBrains Mono", monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (let i = 0; i < ambient.length; i++) {
          const p = ambient[i];
          p.y += p.vy;
          if (p.y < -12) { p.y = h + 12; p.x = Math.random() * w; }
          const a = p.a * (0.7 + Math.sin(t + p.phase) * 0.3);
          ctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
          ctx.fillText(p.ch, p.x, p.y);
        }

        // Interactive cursor spotlight halo
        if (mouse.active) {
          const grad = ctx.createRadialGradient(mouse.x, mouse.y, 0, mouse.x, mouse.y, radius * 1.15);
          grad.addColorStop(0, "rgba(255,255,255,0.09)");
          grad.addColorStop(1, "rgba(255,255,255,0)");
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, w, h);
        }

        ctx.font = `600 ${fontSize}px "JetBrains Mono", monospace`;

        for (let i = 0; i < cells.length; i++) {
          const c = cells[i];
          const dx = c.bx - mouse.x;
          const dy = c.by - mouse.y;
          const dist = Math.hypot(dx, dy);

          // Gentle breathing vertical wave unique to REAL$HIT
          const waveY = Math.sin(t * 0.9 + c.bx * 0.012) * 2.2;
          let tx = c.bx;
          let ty = c.by + waveY;
          let ch = c.ch;
          let alpha = c.baseAlpha + Math.sin(t * 1.6 + c.phase) * 0.09;

          if (mouse.active && dist < radius) {
            const force = 1 - dist / radius;
            const angle = Math.atan2(dy, dx);
            const push = force * 20;
            tx = c.bx + Math.cos(angle) * push;
            ty = c.by + waveY + Math.sin(angle) * push;
            alpha = Math.min(1, alpha + force * 0.78);
            if (Math.random() < force * 0.38) {
              ch = SCRAMBLE[Math.floor(Math.random() * SCRAMBLE.length)];
            }
          }

          c.x += (tx - c.x) * 0.16;
          c.y += (ty - c.y) * 0.16;

          ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
          ctx.fillText(ch, c.x, c.y);
        }

        requestAnimationFrame(renderAscii);
      }
      requestAnimationFrame(renderAscii);
    }

    const enterSite = () => {
      if (!gateActive) return;
      el.enterGate.classList.add("is-entering");
      if (el.siteShell) el.siteShell.classList.remove("awaiting-enter");
      document.body.style.overflow = "";
      if (audioReady && !userPausedManually) {
        el.bgAudio.play().catch(() => {});
      }
      setTimeout(() => {
        gateActive = false;
        el.enterGate.classList.add("hidden");
      }, 850);
    };

    el.enterGate.addEventListener("click", enterSite, { once: true });
    if (el.enterGateBtn) {
      el.enterGateBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        enterSite();
      }, { once: true });
    }
  } else if (el.enterGate) {
    el.enterGate.classList.add("hidden");
  }

  // --- Subtle Monochrome Floating Ash / Mist Particles ---
  function initAshCanvas() {
    const canvas = document.getElementById("ash-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    let w = (canvas.width = window.innerWidth);
    let h = (canvas.height = window.innerHeight);

    const count = Math.min(110, Math.floor((w * h) / 11000));
    const particles = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: Math.random() * 2.8 + 0.9,
      vy: Math.random() * 0.45 + 0.16,
      vx: (Math.random() - 0.5) * 0.28,
      a: Math.random() * 0.62 + 0.28,
      phase: Math.random() * Math.PI * 2
    }));

    function resize() {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
    }
    window.addEventListener("resize", resize, { passive: true });

    let t = 0;
    function frame() {
      t += 0.012;
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.y += p.vy;
        p.x += p.vx + Math.sin(t + p.phase) * 0.14;
        if (p.y > h + 10) {
          p.y = -10;
          p.x = Math.random() * w;
        }
        if (p.x < -10) p.x = w + 10;
        if (p.x > w + 10) p.x = -10;

        const alpha = p.a * (0.76 + Math.sin(t * 2 + p.phase) * 0.24);
        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 2.2);
        grad.addColorStop(0, `rgba(255,255,255,${alpha.toFixed(3)})`);
        grad.addColorStop(0.45, `rgba(255,255,255,${(alpha * 0.55).toFixed(3)})`);
        grad.addColorStop(1, "rgba(255,255,255,0)");
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 2.2, 0, Math.PI * 2);
        ctx.fillStyle = grad;
        ctx.fill();
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  // --- Hero Chrome-Cross Video Clip (mouse parallax + fades out when scrolling to rosters) ---
  function initScrollOrbitClip() {
    const orb = document.getElementById("scroll-clip-orb");
    const video = document.getElementById("scroll-clip-video");
    if (!orb || !video) return;

    video.muted = true;
    video.play().catch(() => {});

    let current = 0;
    let target = 0;
    let mouseTargetX = 0;
    let mouseTargetY = 0;
    let mouseX = 0;
    let mouseY = 0;

    function computeTarget() {
      const fadeDistance = Math.max(260, window.innerHeight * 0.72);
      target = Math.min(1, Math.max(0, window.scrollY / fadeDistance));
    }

    window.addEventListener("scroll", computeTarget, { passive: true });
    window.addEventListener("resize", computeTarget, { passive: true });
    window.addEventListener("pointermove", (e) => {
      mouseTargetX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      mouseTargetY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    }, { passive: true });
    window.addEventListener("pointerleave", () => {
      mouseTargetX = 0;
      mouseTargetY = 0;
    }, { passive: true });
    computeTarget();
    current = target;

    function tick() {
      current += (target - current) * 0.12;
      mouseX += (mouseTargetX - mouseX) * 0.07;
      mouseY += (mouseTargetY - mouseY) * 0.07;

      const heroShiftX = -Math.min(window.innerWidth * 0.22, 290);
      const px = mouseX * 26;
      const py = mouseY * 18;
      const tilt = mouseX * 5.5;
      const driftY = current * -36;
      const scale = 1 - current * 0.08 + Math.hypot(mouseX, mouseY) * 0.025;
      const opacity = Math.max(0, 1 - current * 1.15);

      orb.style.transform = `translate(calc(-50% + ${(heroShiftX + px).toFixed(1)}px), calc(-50% + ${(driftY + py).toFixed(1)}px)) rotate(${tilt.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
      orb.style.opacity = opacity.toFixed(3);
      orb.style.visibility = opacity <= 0.01 ? "hidden" : "visible";
      requestAnimationFrame(tick);
    }

    requestAnimationFrame(tick);
  }

  // --- Slow Monochrome Smoke Effect (hero + roster) with Interactive Mouse Plumes ---
  function initRosterSmoke() {
    const stage = document.getElementById("roster-smoke-stage");
    const canvas = document.getElementById("roster-smoke-canvas");
    if (!stage || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Pre-render soft organic smoke puff offscreen (brighter monochrome core for clear visibility)
    const puffSize = 256;
    const puff = document.createElement("canvas");
    puff.width = puffSize;
    puff.height = puffSize;
    const pctx = puff.getContext("2d");
    const g = pctx.createRadialGradient(128, 128, 4, 128, 128, 128);
    g.addColorStop(0, "rgba(255, 255, 255, 0.42)");
    g.addColorStop(0.28, "rgba(215, 215, 215, 0.22)");
    g.addColorStop(0.6, "rgba(155, 155, 155, 0.08)");
    g.addColorStop(1, "rgba(0, 0, 0, 0)");
    pctx.fillStyle = g;
    pctx.fillRect(0, 0, puffSize, puffSize);

    let w = (canvas.width = window.innerWidth);
    let h = (canvas.height = window.innerHeight);

    // Layered ambient smoke clouds + bottom mist bank
    const count = w < 640 ? 20 : 34;
    const wisps = Array.from({ length: count }, (_, idx) => {
      const isBottomMist = idx < Math.floor(count * 0.42);
      return {
        x: Math.random() * (w + 320) - 160,
        y: isBottomMist
          ? h - Math.random() * (h * 0.34)
          : Math.random() * (h + 260) - 130,
        size: isBottomMist ? Math.random() * 440 + 360 : Math.random() * 340 + 240,
        vx: (Math.random() - 0.5) * 0.28,
        vy: isBottomMist ? -(Math.random() * 0.1 + 0.02) : -(Math.random() * 0.24 + 0.08),
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.0022,
        alpha: isBottomMist ? Math.random() * 0.24 + 0.18 : Math.random() * 0.22 + 0.12,
        phase: Math.random() * Math.PI * 2,
        isBottomMist
      };
    });

    // Fine rising smoke/ash motes for a crisp particle texture
    const moteCount = w < 640 ? 28 : 52;
    const motes = Array.from({ length: moteCount }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: Math.random() * 2.2 + 0.7,
      vx: (Math.random() - 0.5) * 0.26,
      vy: -(Math.random() * 0.42 + 0.14),
      alpha: Math.random() * 0.48 + 0.18,
      phase: Math.random() * Math.PI * 2
    }));

    // Interactive cursor smoke trail puffs
    const trail = [];
    const mouse = { x: -9999, y: -9999, lastX: -9999, lastY: -9999, active: false };

    window.addEventListener("pointermove", (e) => {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      mouse.active = true;
      const moveDist = Math.hypot(mouse.x - mouse.lastX, mouse.y - mouse.lastY);
      if (moveDist > 14 || mouse.lastX < -999) {
        const vx = mouse.lastX < -999 ? 0 : (mouse.x - mouse.lastX) * 0.045;
        const vy = mouse.lastY < -999 ? -0.4 : (mouse.y - mouse.lastY) * 0.045 - 0.4;
        trail.push({
          x: mouse.x + (Math.random() - 0.5) * 16,
          y: mouse.y + (Math.random() - 0.5) * 16,
          size: Math.random() * 110 + 100,
          vx,
          vy,
          life: 1,
          decay: Math.random() * 0.011 + 0.01,
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 0.014
        });
        if (trail.length > 42) trail.shift();
        mouse.lastX = mouse.x;
        mouse.lastY = mouse.y;
      }
    }, { passive: true });

    window.addEventListener("pointerleave", () => {
      mouse.active = false;
      mouse.lastX = -9999;
      mouse.lastY = -9999;
    }, { passive: true });

    function resize() {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
    }
    window.addEventListener("resize", resize, { passive: true });

    stage.style.opacity = "1";

    let t = 0;
    function frame() {
      t += 0.007;
      ctx.clearRect(0, 0, w, h);

      // Soft ambient spotlight following mouse pointer
      if (mouse.active) {
        const mg = ctx.createRadialGradient(mouse.x, mouse.y, 0, mouse.x, mouse.y, 290);
        mg.addColorStop(0, "rgba(255, 255, 255, 0.11)");
        mg.addColorStop(0.5, "rgba(255, 255, 255, 0.035)");
        mg.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = mg;
        ctx.fillRect(0, 0, w, h);
      }

      // Ambient slow-drifting smoke clouds (gently pushed by cursor)
      for (let i = 0; i < wisps.length; i++) {
        const s = wisps[i];
        s.x += s.vx + Math.sin(t + s.phase) * 0.18;
        s.y += s.vy;
        s.rot += s.vRot;

        if (mouse.active) {
          const dx = s.x - mouse.x;
          const dy = s.y - mouse.y;
          const d = Math.hypot(dx, dy);
          if (d < 260 && d > 1) {
            const push = (1 - d / 260) * 1.35;
            s.x += (dx / d) * push;
            s.y += (dy / d) * push;
          }
        }

        if (s.isBottomMist && s.y < h * 0.48) {
          s.y = h + s.size * 0.35;
          s.x = Math.random() * (w + 260) - 130;
        } else if (s.y < -s.size * 0.65) {
          s.y = h + s.size * 0.55;
          s.x = Math.random() * (w + 220) - 110;
        }
        if (s.x < -s.size * 0.65) s.x = w + s.size * 0.5;
        if (s.x > w + s.size * 0.65) s.x = -s.size * 0.5;

        const pulse = 0.84 + Math.sin(t * 1.5 + s.phase) * 0.16;
        ctx.save();
        ctx.globalAlpha = s.alpha * pulse;
        ctx.translate(s.x, s.y);
        ctx.rotate(s.rot);
        ctx.drawImage(puff, -s.size / 2, -s.size / 2, s.size, s.size);
        ctx.restore();
      }

      // Fine rising smoke particles
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        m.x += m.vx + Math.sin(t * 1.6 + m.phase) * 0.22;
        m.y += m.vy;
        if (m.y < -12) {
          m.y = h + 12;
          m.x = Math.random() * w;
        }
        if (m.x < -12) m.x = w + 12;
        if (m.x > w + 12) m.x = -12;

        const a = m.alpha * (0.72 + Math.sin(t * 2.2 + m.phase) * 0.28);
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
        ctx.fill();
      }

      // Mouse-spawned curling smoke trail
      for (let i = trail.length - 1; i >= 0; i--) {
        const p = trail[i];
        p.x += p.vx;
        p.y += p.vy;
        p.size += 1.6;
        p.rot += p.vRot;
        p.life -= p.decay;
        if (p.life <= 0) {
          trail.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = p.life * 0.42;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.drawImage(puff, -p.size / 2, -p.size / 2, p.size, p.size);
        ctx.restore();
      }

      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  // Boot (render immediately from local cache, then sync live data from Supabase)
  applySiteText();
  renderRoster();
  initVisitorCounter();
  initBackgroundAudio();
  initAshCanvas();
  initRosterSmoke();
  initScrollOrbitClip();

  if (store.loadRemoteConfig) {
    store.loadRemoteConfig().then((remoteConfig) => {
      if (!remoteConfig) return;
      config = remoteConfig;
      applySiteText();
      renderRoster();
      // Refresh music playlist from live Supabase config if audio hasn't started playing yet
      if (el.bgAudio && el.bgAudio.paused) {
        initBackgroundAudio();
      }
    }).catch(() => {});
  }
})();
