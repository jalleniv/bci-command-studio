/* BCI Command Studio additive ops: socials, edit chat, post & schedule. */
(function () {
  const PLATFORMS = [
    { id: "instagram", label: "Instagram" },
    { id: "tiktok", label: "TikTok" },
    { id: "facebook", label: "Facebook" },
    { id: "linkedin", label: "LinkedIn" },
    { id: "x", label: "X" },
    { id: "youtube", label: "YouTube" },
  ];
  const GROUPS = [
    { id: "bci", label: "BCI Company", lockedBot: "Social Media Manager" },
    { id: "joe", label: "Joe's Socials", lockedBot: "Social Media Manager" },
    { id: "samuel", label: "Samuel's Socials", lockedBot: null },
    { id: "casey", label: "Casey's Socials", lockedBot: null },
  ];
  const FALLBACK_BOTS = [
    "Head of Marketing",
    "Brand Strategist",
    "Content Strategist",
    "Content Creator",
    "Creative Designer",
    "Social Media Manager",
    "Content Research Analyst",
    "Trend Scout",
    "Paid Ads Manager",
    "Personal Brand",
    "Customer Proof Desk",
  ];
  const MARKETING_BOT_NAMES = new Set(FALLBACK_BOTS.map((name) => name.toLowerCase()));
  const MARKETING_BOT_SLUGS = new Set(FALLBACK_BOTS.map((name) => slugifyBotName(name)));
  const MARKETING_BOT_LANES = {
    "Head of Marketing": "Campaign & priority lead",
    "Brand Strategist": "Brand voice & positioning",
    "Content Strategist": "Hook, pacing & virality brief",
    "Content Creator": "Script, captions & copy",
    "Creative Designer": "Cuts, zooms, audio & render",
    "Social Media Manager": "Platform formatting & publish prep",
    "Content Research Analyst": "Audience & proof insights",
    "Trend Scout": "Trend format & retention mechanics",
    "Paid Ads Manager": "Paid hook & ad-readiness",
    "Personal Brand": "Founder voice & image",
    "Customer Proof Desk": "Claims & compliance check",
  };
  const PARALLEL_EDIT_MODE = "all_11_bots";
  const LS_SOCIALS = "bci.studio.socials";
  const LS_POSTS = "bci.studio.posts";
  const LS_EDITS = "bci.studio.edits";
  const LS_CHAT_CLIP = "bci.studio.chatClip";
  const NAV_SOCIALS = "studio-ops-nav-socials";
  const NAV_POST = "studio-ops-nav-post";
  const NAV_CHAT = "studio-ops-nav-chat";
  const NAV_VAULT = "studio-ops-nav-vault";
  const NAV_WRAP = "studio-ops-nav-wrap";
  const HEADER_POST = "studio-ops-header-post";
  const HEADER_CHAT = "studio-ops-header-chat";
  const HEADER_SOCIALS = "studio-ops-header-socials";
  const HEADER_VAULT = "studio-ops-header-vault";
  const TEXT_POST_ID = "text-link-post";
  const GENERAL_CLIP_ID = "general-new-video";
  const GENERAL_CLIP_TITLE = "General / New Video";
  const CHAT_PLACEHOLDER = "Text Command Studio...";
  const CHAT_EDIT_PLACEHOLDER = "Text a tweak for this clip...";
  const UPLOAD_HINT = "Use MP4, WebM, MOV, M4A, MP3, WAV, AAC, OGG, FLAC, JPEG, PNG, GIF, WebP, or HEIC.";
  const CHAT_CHIPS = ["Make the hook punchier", "Cut the pause at 0:04", "Give me a caption idea"];
  const CLIP_FOLDERS = ["Founders On-Camera", "Deal Stories", "Shop B-Roll", "Raven Demos"];
  const DEFAULT_UPLOAD_FOLDER = "Founders On-Camera";
  const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
  const ALLOWED_MIME = new Set([
    "video/mp4", "video/webm", "video/quicktime",
    "image/jpeg", "image/png", "image/webp", "image/gif",
    "audio/mp4", "audio/mpeg", "audio/wav", "audio/aac",
    "audio/ogg", "audio/webm", "audio/flac",
  ]);
  const FILE_ACCEPT = "video/mp4,video/webm,video/quicktime,.mp4,.mov,.webm,.m4v,image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.gif,.heic,.heif,audio/mp4,audio/x-m4a,audio/mpeg,audio/wav,audio/x-wav,audio/aac,audio/ogg,audio/webm,audio/flac,.m4a,.mp3,.wav,.aac,.ogg,.flac";
  const LIVE_STEPS = ["Uploading", "Cutting & Captions", "Rendering"];

  const state = {
    view: null,
    socials: normalizeSocials(loadJson(LS_SOCIALS, defaultSocials())),
    posts: loadJson(LS_POSTS, []),
    edits: loadJson(LS_EDITS, {}),
    bots: FALLBACK_BOTS.slice(),
    botBridge: null,
    me: null,
    chatClipId: (loadJson(LS_CHAT_CLIP, {}) || {}).id || GENERAL_CLIP_ID,
    chatClipTitle: (loadJson(LS_CHAT_CLIP, {}) || {}).title || GENERAL_CLIP_TITLE,
    postClipId: "",
    postClipTitle: "",
    postCaption: "",
    postCaptionEdited: false,
    postCaptionOpen: false,
    postAccountGroup: "",
    postAccountChosen: false,
    postPlatforms: null,
    postScheduleOpen: false,
    postWhenNow: true,
    postDate: "",
    postTime: "",
    chatOpen: true,
    botJobs: [],
    liveProgressStartedAt: 0,
    awaitingReplyAt: 0,
    videoWorkActive: false,
    botDetailsOpen: false,
    phonePreview: null,
    pointerBusy: false,
    stickChatBottom: false,
    chatDraft: "",
    clips: [],
    rawVault: [],
    clipCaptionDrafts: {},
    clipCaptionDirty: {},
    clipCaptionNote: "",
    notice: "",
    postWarning: "",
    testResults: {},
    testFailed: {},
    listening: false,
    pendingAttach: null,
    uploadStatus: "",
    uploadBusy: false,
    attachError: "",
    rawVaultFilter: "all",
    rawVaultQuery: "",
    rawVaultLimit: 24,
    rawVaultError: "",
    rawVaultStatus: "",
    sendingChat: false,
  };

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }
  function saveJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
  }
  function clipIdFromTitle(title) {
    return String(title || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60) || "clip";
  }
  function slugifyBotName(name) {
    return String(name || "")
      .toLowerCase()
      .replace(/&/g, "and")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  }
  function isMarketingBotName(value) {
    const raw = String(value || "").trim();
    if (!raw) return false;
    return MARKETING_BOT_NAMES.has(raw.toLowerCase()) || MARKETING_BOT_SLUGS.has(slugifyBotName(raw));
  }
  function filterMarketingBots(list) {
    const incoming = Array.isArray(list) ? list : [];
    return FALLBACK_BOTS.map((name) => {
      const match = incoming.find((bot) => {
        if (typeof bot === "string") return bot.trim().toLowerCase() === name.toLowerCase();
        const botName = String(bot?.name ?? "").trim();
        const botSlug = String(bot?.slug ?? slugifyBotName(botName)).trim();
        return botName.toLowerCase() === name.toLowerCase() || botSlug === slugifyBotName(name);
      });
      if (!match) return name;
      if (typeof match === "string") return name;
      return { ...match, name, slug: match.slug || slugifyBotName(name), active: true };
    });
  }
  function filterMarketingBotNames(list) {
    return filterMarketingBots(list).map((bot) => (typeof bot === "string" ? bot : bot.name));
  }
  function sanitizePersonalBots(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    const seen = new Set();
    for (const item of raw.slice(0, 40)) {
      const name = String(item?.name ?? "").trim().slice(0, 80);
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        name,
        botId: String(item?.botId ?? "").trim().slice(0, 120),
        webhookUrl: String(item?.webhookUrl ?? "").trim().slice(0, 400),
      });
    }
    return out;
  }
  function emptyPlatform() {
    return { handle: "", url: "", connected: false };
  }
  function connectedPlatform(handle, url) {
    return { handle, url, connected: true };
  }
  function defaultSocials() {
    const groups = {};
    for (const g of GROUPS) {
      const platforms = {};
      for (const p of PLATFORMS) platforms[p.id] = emptyPlatform();
      groups[g.id] = {
        id: g.id,
        label: g.label,
        bot: g.lockedBot || "",
        botId: "",
        webhookUrl: "",
        botLocked: Boolean(g.lockedBot),
        personalBots: [],
        platforms,
      };
    }
    groups.bci.platforms.instagram = connectedPlatform("@bcicapital", "https://www.instagram.com/bcicapital/");
    groups.bci.platforms.facebook = connectedPlatform("@bcicapital", "https://www.facebook.com/bcicapital");
    groups.bci.platforms.linkedin = connectedPlatform("BCI Capital", "https://www.linkedin.com/company/bci-capital/");
    groups.bci.platforms.x = connectedPlatform("@bcicapitalio", "https://x.com/bcicapitalio");
    groups.joe.platforms.tiktok = connectedPlatform("@joe.allen121", "https://www.tiktok.com/@joe.allen121");
    groups.joe.platforms.facebook = connectedPlatform("Joe Allen", "https://www.facebook.com/profile.php?id=61595574287716");
    groups.joe.platforms.linkedin = connectedPlatform("Joe Allen IV", "https://www.linkedin.com/in/joealleniv/");
    groups.joe.platforms.x = connectedPlatform("@JoeAllenIV15", "https://x.com/JoeAllenIV15");
    return { groups };
  }
  function normalizeSocials(raw) {
    const next = defaultSocials();
    const incoming = raw?.groups && typeof raw.groups === "object" ? raw.groups : {};
    for (const g of GROUPS) {
      const src = incoming[g.id] || {};
      const group = next.groups[g.id];
      const plats = src.platforms && typeof src.platforms === "object" ? src.platforms : {};
      for (const p of PLATFORMS) {
        const hasSaved = Object.prototype.hasOwnProperty.call(plats, p.id) && plats[p.id] != null;
        const row = hasSaved ? plats[p.id] : group.platforms[p.id];
        group.platforms[p.id] = {
          handle: String(row.handle || "").trim(),
          url: String(row.url || "").trim(),
          connected: Boolean(row.connected) || Boolean(String(row.handle || "").trim()) || Boolean(String(row.url || "").trim()),
        };
      }
      if (g.id === "bci") {
        const facebook = group.platforms.facebook || {};
        const handle = String(facebook.handle || "").trim().toLowerCase();
        const url = String(facebook.url || "").trim().toLowerCase();
        if (handle === "@bciacquisitions" || url.includes("facebook.com/bciacquisitions")) {
          group.platforms.facebook = connectedPlatform("@bcicapital", "https://www.facebook.com/bcicapital");
        }
      }
      if (g.lockedBot) {
        group.bot = g.lockedBot;
        group.botLocked = true;
        continue;
      }
      group.personalBots = sanitizePersonalBots(src.personalBots);
      group.bot = String(src.bot || "").trim().slice(0, 80);
      group.botId = String(src.botId || "").trim().slice(0, 120);
      group.webhookUrl = String(src.webhookUrl || "").trim().slice(0, 400);
      if (group.bot && !group.personalBots.some((b) => b.name === group.bot)) {
        group.personalBots.push({ name: group.bot, botId: group.botId, webhookUrl: group.webhookUrl });
      }
      const selected = group.personalBots.find((b) => b.name === group.bot);
      if (selected) {
        if (!group.botId) group.botId = selected.botId;
        if (!group.webhookUrl) group.webhookUrl = selected.webhookUrl;
      }
    }
    return next;
  }
  function assignedBot(groupId) {
    if (groupId === "bci" || groupId === "joe") return "Social Media Manager";
    const bot = state.socials?.groups?.[groupId]?.bot;
    return (bot && String(bot).trim()) || "Not set — add personal bot";
  }
  function tokenFromStore(store) {
    try {
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i) || "";
        if (!key.includes("auth-token")) continue;
        const parsed = JSON.parse(store.getItem(key) || "null");
        const token = parsed?.access_token || parsed?.currentSession?.access_token;
        if (token) return token;
      }
    } catch { /* ignore */ }
    return null;
  }
  function tokenFromSession() {
    return tokenFromStore(sessionStorage) || tokenFromStore(localStorage);
  }
  function socialsEditorBusy() {
    if (state.view !== "socials") return false;
    const panel = document.getElementById("studio-ops-panel");
    const active = document.activeElement;
    return Boolean(panel && active && panel.contains(active) && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName));
  }
  function captionEditorBusy() {
    const active = document.activeElement;
    if (!active || !active.closest) return false;
    return Boolean(active.closest("#studio-ops-caption, #studio-ops-phone-caption, .studio-ops-card-caption, .studio-ops-phone-caption"));
  }
  function panelEditorBusy() {
    const panel = document.getElementById("studio-ops-panel");
    const active = document.activeElement;
    if (captionEditorBusy()) return true;
    return Boolean(panel && active && panel.contains(active) && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName));
  }
  async function api(path, opts) {
    const headers = new Headers((opts && opts.headers) || {});
    const token = tokenFromSession();
    if (!token) throw new Error("Not signed in");
    headers.set("Authorization", "Bearer " + token);
    if (opts && opts.body && !headers.has("content-type")) headers.set("content-type", "application/json");
    const res = await fetch(path, { ...(opts || {}), headers, cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || ("Request failed (" + res.status + ")"));
    return data;
  }
  function founderName() {
    const pill = document.querySelector(".user-pill");
    const text = (pill && pill.childNodes[0] && pill.childNodes[0].textContent) || "";
    return (state.me && (state.me.displayName || state.me.actor)) || text.trim() || "Founder";
  }
  function currentVideoView() {
    const active = document.querySelector(".sidebar .nav-btn.active");
    const label = (active && active.textContent) || "";
    if (/Cutting Now/i.test(label)) return "cutting";
    if (/Finished Library/i.test(label)) return "library";
    if (document.querySelector(".cutting-layout")) return "cutting";
    if (document.querySelector(".library-mosaic, .library-grid")) return "library";
    return null;
  }
  function clipUrlFromDom(title) {
    const links = [...document.querySelectorAll("a[href]")];
    const match = links.find((a) => {
      const href = a.getAttribute("href") || "";
      const text = (a.textContent || "") + " " + href;
      return /download|rendered|\.mp4/i.test(text) && (!title || text.toLowerCase().includes(String(title).toLowerCase()) || /download/i.test(a.textContent || ""));
    });
    if (match && match.href && match.href !== "#") return match.href;
    const video = document.querySelector("video[src], video source[src]");
    return (video && (video.src || video.getAttribute("src"))) || "";
  }
  function collectClips(opts) {
    const clips = [];
    const seen = new Set();
    const remember = (title, extra) => {
      const clean = String(title || "").trim();
      if (!clean || seen.has(clean.toLowerCase())) return;
      seen.add(clean.toLowerCase());
      clips.push({
        id: (extra && (extra.workspaceId || extra.id)) || clipIdFromTitle(clean),
        title: clean,
        url: (extra && extra.url) || clipUrlFromDom(clean),
        workspaceId: extra && extra.workspaceId,
        status: extra && extra.status,
        processingStatus: extra && extra.processingStatus,
        rawUrl: extra && extra.rawUrl,
        renderedUrl: extra && extra.renderedUrl,
        downloadUrl: extra && extra.downloadUrl,
        thumbUrl: extra && extra.thumbUrl,
        folder: extra && extra.folder,
        mime: extra && extra.mime,
        caption: extra && extra.caption,
        notes: extra && extra.notes,
        createdAt: extra && extra.createdAt,
        width: extra && extra.width,
        height: extra && extra.height,
        filename: extra && extra.filename,
        sample: extra && extra.sample,
        storagePath: extra && extra.storagePath,
        sizeBytes: extra && extra.sizeBytes,
        durationSec: extra && extra.durationSec,
      });
    };
    (state.clips || []).forEach((clip) => remember(clip.title, clip));
    document.querySelectorAll(".clip-slot strong, .clip-row strong, .library-card strong, .cut-card strong").forEach((el) => {
      remember(el.textContent);
    });
    const desk = document.querySelector(".sample-tag");
    const deskTitle = document.querySelector(".cutting-layout .panel:last-child h3, .panel h3");
    if (desk && /ON THE DESK/i.test(desk.textContent || "") && deskTitle) {
      remember(deskTitle.textContent);
    }
    if (clips.length) state.clips = clips.slice();
    if (clips.length === 0 && !(opts && opts.allowEmpty)) {
      clips.push({ id: "studio-video", title: "Current studio video", url: clipUrlFromDom("") });
    }
    return clips;
  }
  function chatClips() {
    const clips = [{ id: GENERAL_CLIP_ID, title: GENERAL_CLIP_TITLE }, ...collectClips({ allowEmpty: true })];
    const seen = new Set(clips.map((clip) => String(clip.id)));
    Object.keys(state.edits || {}).forEach((id) => {
      if (!id || seen.has(id) || id === GENERAL_CLIP_ID) return;
      const thread = Array.isArray(state.edits[id]) ? state.edits[id] : [];
      if (!thread.length) return;
      const titled = [...thread].reverse().find((msg) => msg && msg.clipTitle);
      clips.push({ id, title: (titled && titled.clipTitle) || id });
      seen.add(id);
    });
    return clips;
  }
  function formatChatTime(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  }
  function mapWorkspaceClip(clip) {
    return {
      id: String(clip.id || clipIdFromTitle(clip.title)),
      title: String(clip.title || clip.filename || "").trim(),
      url: clip.rendered_url || clip.raw_url || "",
      workspaceId: clip.id,
      filename: clip.filename || "",
      status: clip.status || "raw",
      processingStatus: clip.processing_status || "",
      rawUrl: clip.raw_url || "",
      renderedUrl: clip.rendered_url || "",
      downloadUrl: clip.rendered_download_url || clip.raw_url || "",
      thumbUrl: clip.thumb_url || "",
      folder: clip.folder || "",
      mime: clip.mime || "",
      caption: clip.caption || "",
      notes: clip.auto_sorted_reason || clip.notes || "",
      createdAt: clip.created_at || clip.createdAt || "",
      width: clip.width || null,
      height: clip.height || null,
      sample: Boolean(clip.sample),
      storagePath: clip.storage_path || clip.storagePath || "",
      sizeBytes: clip.size_bytes || clip.sizeBytes || 0,
      durationSec: clip.duration_sec || clip.durationSec || null,
      tags: Array.isArray(clip.tags) ? clip.tags : [],
    };
  }
  function isVaultOnlyClip(clip) {
    if (!clip) return false;
    if (String(clip.status || "").toLowerCase() === "raw_vault") return true;
    const tags = Array.isArray(clip.tags) ? clip.tags : [];
    return tags.some((tag) => String(tag || "").toLowerCase() === "raw-vault");
  }
  function libraryWorkspaceClips(clips) {
    return (Array.isArray(clips) ? clips : [])
      .filter((clip) => clip && clip.title && String(clip.status || "").toLowerCase() !== "archived" && !isVaultOnlyClip(clip))
      .map(mapWorkspaceClip);
  }
  function applyWorkspacePayload(workspace, opts) {
    if (!workspace || typeof workspace !== "object") return;
    if (Array.isArray(workspace.clips)) {
      state.clips = libraryWorkspaceClips(workspace.clips);
      if (opts && opts.keepCaptionDrafts) {
        state.clips = state.clips.map((clip) => {
          const id = clipRecordId(clip);
          if (id && state.clipCaptionDirty[id] && Object.prototype.hasOwnProperty.call(state.clipCaptionDrafts, id)) {
            return { ...clip, caption: state.clipCaptionDrafts[id] };
          }
          return clip;
        });
      }
    }
    if (Array.isArray(workspace.rawVault)) {
      state.rawVault = workspace.rawVault.filter((clip) => clip && (clip.title || clip.filename)).map(mapWorkspaceClip);
    } else if (Array.isArray(workspace.clips)) {
      state.rawVault = (state.clips || []).slice();
    }
  }
  function formatBytes(bytes) {
    const size = Number(bytes) || 0;
    if (size < 1024) return size + " B";
    if (size < 1024 * 1024) return (size / 1024).toFixed(1) + " KB";
    return (size / (1024 * 1024)).toFixed(1) + " MB";
  }
  function canonicalMime(type) {
    const mime = String(type || "").toLowerCase().trim();
    if (mime === "image/jpg" || mime === "image/pjpeg") return "image/jpeg";
    if (mime === "image/heif" || mime === "image/heic-sequence" || mime === "image/heif-sequence") return "image/heic";
    if (mime === "audio/x-m4a" || mime === "audio/m4a") return "audio/mp4";
    if (mime === "audio/x-wav" || mime === "audio/wave" || mime === "audio/vnd.wave") return "audio/wav";
    if (mime === "audio/mp3") return "audio/mpeg";
    if (mime === "audio/x-aac") return "audio/aac";
    if (mime === "audio/x-flac") return "audio/flac";
    return mime;
  }
  function mimeFromName(name) {
    const value = String(name || "").toLowerCase();
    if (value.endsWith(".mp4") || value.endsWith(".m4v")) return "video/mp4";
    if (value.endsWith(".webm")) return "video/webm";
    if (value.endsWith(".mov") || value.endsWith(".qt")) return "video/quicktime";
    if (value.endsWith(".jpg") || value.endsWith(".jpeg")) return "image/jpeg";
    if (value.endsWith(".png")) return "image/png";
    if (value.endsWith(".webp")) return "image/webp";
    if (value.endsWith(".gif")) return "image/gif";
    if (value.endsWith(".heic") || value.endsWith(".heif")) return "image/heic";
    if (value.endsWith(".m4a")) return "audio/mp4";
    if (value.endsWith(".mp3")) return "audio/mpeg";
    if (value.endsWith(".wav")) return "audio/wav";
    if (value.endsWith(".aac")) return "audio/aac";
    if (value.endsWith(".ogg") || value.endsWith(".oga")) return "audio/ogg";
    if (value.endsWith(".flac")) return "audio/flac";
    return "";
  }
  function mimeFromFile(file) {
    const type = canonicalMime(file && file.type);
    const fromName = mimeFromName(file && file.name);
    if (fromName && (!type || type === "application/octet-stream" || (type === "video/mp4" && (fromName.startsWith("image/") || fromName.startsWith("audio/"))))) {
      return fromName;
    }
    if (ALLOWED_MIME.has(type) || type === "image/heic") return type;
    return fromName || type;
  }
  function fileWithMime(file, mime) {
    if (!file || !mime || file.type === mime) return file;
    return new File([file], file.name, { type: mime, lastModified: file.lastModified || Date.now() });
  }
  async function convertHeicToJpeg(file) {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, bitmap.width);
    canvas.height = Math.max(1, bitmap.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not convert that HEIC photo.");
    ctx.drawImage(bitmap, 0, 0);
    if (typeof bitmap.close === "function") bitmap.close();
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((next) => (next ? resolve(next) : reject(new Error("Could not convert that HEIC photo."))), "image/jpeg", 0.92);
    });
    const base = String(file.name || "photo").replace(/\.[^.]+$/, "") || "photo";
    return new File([blob], base + ".jpg", { type: "image/jpeg", lastModified: Date.now() });
  }
  async function prepareStudioFile(file) {
    if (!file) return file;
    const mime = mimeFromFile(file);
    if (mime === "image/heic") {
      try {
        return await convertHeicToJpeg(file);
      } catch {
        throw new Error("This browser could not read that HEIC photo. Export it as JPEG or PNG and drop it again.");
      }
    }
    if (!ALLOWED_MIME.has(mime)) {
      throw new Error(UPLOAD_HINT);
    }
    return fileWithMime(file, mime);
  }
  function dragTypes(ev) {
    try {
      return Array.from((ev && ev.dataTransfer && ev.dataTransfer.types) || []);
    } catch {
      return [];
    }
  }
  function isFileDrag(ev) {
    const dt = ev && ev.dataTransfer;
    if (!dt) return false;
    if (dt.files && dt.files.length) return true;
    const types = dragTypes(ev);
    if (types.includes("Files") || types.includes("application/x-moz-file")) return true;
    if (types.some((type) => /^(image|video|audio)\//.test(type) || type === "public.file-url")) return true;
    // Safari hides file types until drop, so an empty type list still has to be treated as a file drag.
    return types.length === 0;
  }
  function assignFileToInput(input, file) {
    if (!input || !file) return;
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function setIngestDropError(message) {
    const zone = document.querySelector(".dropzone");
    if (!zone || !zone.parentElement) return;
    let el = zone.parentElement.querySelector(".studio-ops-drop-error");
    if (!message) {
      if (el) el.remove();
      return;
    }
    if (!el) {
      el = document.createElement("p");
      el.className = "studio-ops-attach-error studio-ops-drop-error";
      zone.after(el);
    }
    el.textContent = message;
  }
  function titleFromFilename(name) {
    return String(name || "clip").replace(/\.[^.]+$/, "").trim().slice(0, 120) || "Uploaded clip";
  }
  function selectedChatClip() {
    return chatClips().find((clip) => clip.id === state.chatClipId || clip.workspaceId === state.chatClipId) || null;
  }
  function threadForClipId(clipId) {
    const id = String(clipId || "");
    if (Array.isArray(state.edits[id]) && state.edits[id].length) return state.edits[id];
    const clip = chatClips().find((item) => item.id === id || item.workspaceId === id);
    const slug = clip ? clipIdFromTitle(clip.title) : "";
    if (slug && slug !== id && Array.isArray(state.edits[slug]) && state.edits[slug].length) return state.edits[slug];
    return state.edits[id] || [];
  }
  function parallelEditBots(status) {
    return FALLBACK_BOTS.map((name) => ({
      name,
      slug: slugifyBotName(name),
      role: MARKETING_BOT_LANES[name] || "Marketing lane",
      status: status || "ready",
    }));
  }
  function sanitizeStudioCaption(text) {
    let value = String(text || "").replace(/\s+/g, " ").trim();
    value = value.replace(/\bBCI\s*\([^)]{0,80}\)/gi, "BCI");
    value = value.replace(/\bBCI\s+(stands for|means)\b[^.!?]*/gi, "BCI");
    value = value.replace(/\b(business credit(?:\s*(?:&|and)\s*investments?)|bci acquisitions)\b/gi, "BCI");
    value = value.replace(/\b(\d+(?:\.\d+)?\s*x|double your(?:\s+\w+){0,3}|guaranteed(?:\s+\w+){0,2}|risk[- ]free)\b/gi, "");
    return value.replace(/\s+/g, " ").trim().slice(0, 2200);
  }
  function autoCaptionForClip(clip) {
    const title = String((clip && clip.title) || state.postClipTitle || "Studio video").trim() || "Studio video";
    const existing = sanitizeStudioCaption(clip && clip.caption);
    if (existing && existing.toLowerCase() !== title.toLowerCase()) return existing;
    if (String((clip && clip.id) || state.postClipId) === TEXT_POST_ID) return "A short update from BCI.";
    const folder = String((clip && clip.folder) || "").trim();
    const notes = sanitizeStudioCaption((clip && (clip.notes || clip.autoSortedReason)) || "");
    const parts = [title];
    if (folder) parts.push(folder);
    if (notes && notes.toLowerCase() !== title.toLowerCase()) parts.push(notes);
    return sanitizeStudioCaption(parts.join(" · ") + ". Watch the latest from BCI.");
  }
  function currentPostClip() {
    return postClips().find((clip) => clip.id === state.postClipId) || { id: state.postClipId, title: state.postClipTitle };
  }
  function ensurePostCaption() {
    if (state.postCaptionEdited) return state.postCaption;
    state.postCaption = autoCaptionForClip(currentPostClip());
    return state.postCaption;
  }
  function clipRecordId(clip) {
    return String((clip && (clip.workspaceId || clip.id)) || "").trim();
  }
  function clipCaptionValue(clip) {
    const id = clipRecordId(clip);
    if (id && Object.prototype.hasOwnProperty.call(state.clipCaptionDrafts, id)) return state.clipCaptionDrafts[id];
    const stored = sanitizeStudioCaption(clip && clip.caption);
    if (stored) return stored;
    return autoCaptionForClip(clip);
  }
  function rememberClipCaption(clipId, value, dirty) {
    const id = String(clipId || "").trim();
    if (!id) return;
    state.clipCaptionDrafts[id] = String(value || "");
    if (dirty) state.clipCaptionDirty[id] = true;
  }
  function applyClipCaptionLocal(clipId, caption) {
    const id = String(clipId || "").trim();
    (state.clips || []).forEach((clip) => {
      if (clip && (clip.id === id || clip.workspaceId === id)) clip.caption = caption;
    });
    if (state.postClipId === id || clipRecordId(currentPostClip()) === id) {
      state.postCaption = caption;
      state.postCaptionEdited = true;
    }
    if (state.phonePreview && (state.phonePreview.clipId === id)) state.phonePreview.caption = caption;
  }
  async function saveClipCaption(clipId, rawCaption) {
    const matched = clipByAnyId(clipId);
    const id = clipRecordId(matched) || String(clipId || "").trim();
    const caption = sanitizeStudioCaption(rawCaption);
    if (!id) throw new Error("Pick a video before saving the caption.");
    rememberClipCaption(id, caption, true);
    const data = await api("/api/clips", {
      method: "POST",
      body: JSON.stringify({ action: "caption", id, caption }),
    });
    if (Array.isArray(data.clips) || Array.isArray(data.rawVault)) {
      applyWorkspacePayload(data);
    }
    applyClipCaptionLocal(id, caption);
    delete state.clipCaptionDirty[id];
    state.clipCaptionDrafts[id] = caption;
    state.clipCaptionNote = "Caption saved.";
    return caption;
  }
  function bindCaptionEditor(root) {
    if (!root) return;
    root.querySelectorAll("[data-caption-input]").forEach((input) => {
      if (input.dataset.captionBound === "1") return;
      input.dataset.captionBound = "1";
      input.addEventListener("click", (e) => { e.stopPropagation(); });
      input.addEventListener("pointerdown", (e) => { e.stopPropagation(); });
      input.addEventListener("input", () => {
        rememberClipCaption(input.getAttribute("data-caption-input"), input.value, true);
        if (state.postClipId && (state.postClipId === input.getAttribute("data-caption-input") || clipRecordId(currentPostClip()) === input.getAttribute("data-caption-input"))) {
          state.postCaption = input.value;
          state.postCaptionEdited = true;
        }
      });
    });
    root.querySelectorAll("[data-caption-save]").forEach((btn) => {
      if (btn.dataset.captionBound === "1") return;
      btn.dataset.captionBound = "1";
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const id = btn.getAttribute("data-caption-save") || "";
        const input = root.querySelector(`[data-caption-input="${CSS.escape(id)}"]`) || document.querySelector(`[data-caption-input="${CSS.escape(id)}"]`);
        const value = input ? input.value : (state.clipCaptionDrafts[id] || "");
        btn.disabled = true;
        void saveClipCaption(id, value).then(() => {
          const note = (btn.parentElement && btn.parentElement.querySelector(".studio-ops-caption-note")) || null;
          if (note) note.textContent = "Caption saved.";
          else if (btn.parentElement) {
            const span = document.createElement("span");
            span.className = "meta studio-ops-caption-note";
            span.textContent = "Caption saved.";
            btn.parentElement.appendChild(span);
          }
        }).catch((err) => {
          state.clipCaptionNote = (err && err.message) || "Could not save caption.";
          const note = (btn.parentElement && btn.parentElement.querySelector(".studio-ops-caption-note")) || null;
          if (note) note.textContent = state.clipCaptionNote;
        }).finally(() => { btn.disabled = false; });
      });
    });
  }
  function jobStatusValue(job) {
    return String((job && (job.status || job.statusDetail || job.status_detail)) || "").toLowerCase();
  }
  function isLiveJobStatus(status) {
    return ["queued", "dispatched", "running", "working", "bot_working"].includes(String(status || "").toLowerCase());
  }
  function isDoneJobStatus(status) {
    return ["completed", "done", "finished", "success"].includes(String(status || "").toLowerCase());
  }
  function isFailedJobStatus(status) {
    return ["failed", "error", "dispatch_failed"].includes(String(status || "").toLowerCase());
  }
  function isMetadataTweakPrompt(message) {
    const text = String(message || "");
    if (/\b(burn[- ]?in|subtitles?|re-?caption|on[- ]screen captions?)\b/i.test(text)) return false;
    if (/\b((?:caption|hook|title) ideas?|brainstorm)\b/i.test(text)) return false;
    return /\b(?:change|set|update|rewrite|make)\s+(?:the\s+)?(?:caption|title|notes?)\s+(?:to|as)\b/i.test(text)
      || /\bcaption\s*(?:to|:)\s+\S/i.test(text)
      || /\brename\b.+\b(?:to|as)\b/i.test(text);
  }
  function isVideoWorkPrompt(message) {
    const text = String(message || "");
    if (/^uploaded raw video:/i.test(text.trim())) return true;
    if (isMetadataTweakPrompt(text)) return false;
    if (/\b((?:caption|hook|title) ideas?|brainstorm)\b/i.test(text)) return false;
    if (/\b(pull up|show me|show|find|open|play|bring up|look up|where(?:'s| is)|load|get me)\b/i.test(text)
      && !/\b(edit|re-?edit|cut|trim|crop|render|generate|make (?:a |the )?video|new video)\b/i.test(text)) {
      return false;
    }
    return /\b(edit|re-?edit|cut|trim|crop|re-?cut|render|re-?render|generate|make (?:me )?(?:a |the |another )?video|new video|recut|ffmpeg|b-?roll|zoom(?: in)?|punchier|tighter|pacing|burn[- ]?in|subtitles?|re-?caption|make the hook|cut the pause|upload(?:ed)? raw|make (?:that|it|this) shorter|shorten (?:that|it|this)|boost (?:the )?audio|louder|stitch|dropbox|cut (?:the |that )?stumble)\b/i.test(text);
  }
  function sameChatTurn(a, b) {
    if (!a || !b) return false;
    if (a.id && b.id && a.id === b.id) return true;
    if (String(a.role || "") !== String(b.role || "")) return false;
    if (String(a.message || "") !== String(b.message || "")) return false;
    if (a.pending || b.pending) return true;
    const at = Date.parse(a.createdAt || "") || 0;
    const bt = Date.parse(b.createdAt || "") || 0;
    if (at && bt && Math.abs(at - bt) > 20000) return false;
    return true;
  }
  function mergeChatThread(local, remote) {
    const next = Array.isArray(remote) ? remote.slice() : [];
    (Array.isArray(local) ? local : []).forEach((msg) => {
      if (!msg) return;
      if (next.some((item) => sameChatTurn(item, msg))) return;
      next.push(msg);
    });
    return next.sort((a, b) => (Date.parse((a && a.createdAt) || "") || 0) - (Date.parse((b && b.createdAt) || "") || 0));
  }
  function mergeChatEdits(localEdits, remoteEdits) {
    const remote = remoteEdits && typeof remoteEdits === "object" ? remoteEdits : {};
    const local = localEdits && typeof localEdits === "object" ? localEdits : {};
    const out = {};
    Object.keys(remote).forEach((key) => { out[key] = Array.isArray(remote[key]) ? remote[key].slice() : []; });
    Object.keys(local).forEach((key) => {
      out[key] = mergeChatThread(local[key], out[key]);
    });
    return out;
  }
  function isAwaitingReply() {
    return Boolean(state.awaitingReplyAt) && (Date.now() - state.awaitingReplyAt) < 120000;
  }
  function threadHasBotReplySince(thread, since) {
    return (thread || []).some((msg) => {
      if (!msg || msg.role !== "bot") return false;
      const at = Date.parse(msg.createdAt || "");
      return Number.isFinite(at) && at >= since - 1500;
    });
  }
  function clipTargetsForJob() {
    const clip = selectedChatClip();
    return new Set([state.chatClipId, clip && clip.id, clip && clip.workspaceId].filter(Boolean).map(String));
  }
  function jobMatchesChatThread(job) {
    const targets = clipTargetsForJob();
    const target = String(job.target_id || job.targetId || job.payload?.targetId || job.payload?.metadata?.clipId || "");
    const eventType = String(job.event_type || job.eventType || job.payload?.event || "");
    return targets.has(target) && (!eventType || eventType === "clip.edit_request" || eventType === "clip.render" || eventType === "clip.ingest");
  }
  function matchingEditJobs() {
    const jobs = Array.isArray(state.botJobs) ? state.botJobs : [];
    return jobs.filter(jobMatchesChatThread);
  }
  function activeEditJob() {
    return matchingEditJobs()[0] || null;
  }
  function liveEditJob() {
    return matchingEditJobs().find((job) => isLiveJobStatus(jobStatusValue(job))) || null;
  }
  function botWorkingActive() {
    if (isAwaitingReply() || state.uploadBusy || liveEditJob()) return true;
    return Boolean(state.videoWorkActive && state.liveProgressStartedAt)
      && (Date.now() - state.liveProgressStartedAt) < 120000;
  }
  function workingStartedAt() {
    const job = liveEditJob();
    return Date.parse((job && (job.created_at || job.createdAt)) || "")
      || state.liveProgressStartedAt
      || state.awaitingReplyAt
      || 0;
  }
  function workingElapsedLabel() {
    const started = workingStartedAt();
    if (!started) return "";
    const elapsedSec = Math.max(0, Math.floor((Date.now() - started) / 1000));
    if (elapsedSec < 1) return "";
    return Math.floor(elapsedSec / 60) + ":" + String(elapsedSec % 60).padStart(2, "0");
  }
  function workingStatusLabel() {
    if (isAwaitingReply()) {
      const elapsed = workingElapsedLabel();
      return elapsed ? "Thinking… · " + elapsed : "Thinking…";
    }
    const job = liveEditJob();
    const eventType = String((job && (job.event_type || job.eventType || job.payload?.event)) || "");
    const video = Boolean(
      state.videoWorkActive
      || state.uploadBusy
      || (job && (job.payload?.metadata?.videoWork === true || job.payload?.videoWork === true
        || eventType === "clip.edit_request" || eventType === "clip.render" || eventType === "clip.ingest"))
    );
    const base = video ? "Working on your video…" : "Working on it…";
    return [base, workingElapsedLabel()].filter(Boolean).join(" · ");
  }
  function chatWorkNeedsPoll() {
    return Boolean(isAwaitingReply() || state.uploadBusy || state.videoWorkActive || liveEditJob());
  }
  function jobTimeMs(job) {
    return Date.parse((job && (job.updated_at || job.updatedAt || job.created_at || job.createdAt)) || "") || 0;
  }
  function currentThreadJobSettled() {
    const job = activeEditJob();
    if (!job || liveEditJob()) return false;
    const status = jobStatusValue(job);
    if (!isDoneJobStatus(status) && !isFailedJobStatus(status)) return false;
    const at = jobTimeMs(job);
    if (state.liveProgressStartedAt && at && at + 2000 < state.liveProgressStartedAt) return false;
    return true;
  }
  function liveProgressModel(thread) {
    const job = liveEditJob() || activeEditJob();
    const lastBot = [...(thread || [])].reverse().find((msg) => msg && msg.role === "bot");
    const jobStatus = jobStatusValue(job);
    const clip = selectedChatClip();
    const clipReady = clipStatusLabel(clip) === "Ready";
    const eventType = String((job && (job.event_type || job.eventType || job.payload?.event)) || "");
    const jobVideoWork = Boolean(job) && (eventType === "clip.edit_request" || eventType === "clip.render" || eventType === "clip.ingest" || job.payload?.metadata?.videoWork === true || job.payload?.videoWork === true);
    const optimisticLive = Boolean(state.videoWorkActive && state.liveProgressStartedAt) && (Date.now() - state.liveProgressStartedAt) < 120000 && !currentThreadJobSettled();
    const live = (jobVideoWork && isLiveJobStatus(jobStatus)) || optimisticLive;
    const started = live
      ? (Date.parse((job && (job.created_at || job.createdAt)) || "") || state.liveProgressStartedAt || 0)
      : 0;
    const elapsedSec = started ? Math.max(0, Math.floor((Date.now() - started) / 1000)) : 0;
    const elapsed = Math.floor(elapsedSec / 60) + ":" + String(elapsedSec % 60).padStart(2, "0");
    let progress = Number(job && (job.progress ?? job.payload?.progress ?? lastBot?.progress));
    if (!Number.isFinite(progress) || !live) {
      if (live && jobStatus === "queued") progress = 18;
      else if (live && jobStatus === "dispatched") progress = 36;
      else if (live) progress = 64;
      else if (clipReady || isDoneJobStatus(jobStatus)) progress = 100;
      else progress = 0;
    }
    const header = live ? "WORKING" : (clipReady || isDoneJobStatus(jobStatus) ? "READY" : "IDLE");
    const chipStatus = live ? "Working" : ((header === "READY") ? "Done" : "Standby");
    const pill = live
      ? "All 11 bots working"
      : (header === "READY" ? "All 11 bots done" : "11 bots ready");
    const stage = live
      ? ((job && (job.status_detail || job.statusDetail)) || (lastBot && lastBot.statusDetail) || "Working")
      : (header === "READY" ? "Ready" : "Idle");
    const bots = parallelEditBots(chipStatus.toLowerCase()).map((bot) => ({ ...bot, status: chipStatus }));
    return {
      job,
      live,
      elapsed,
      progress: Math.max(0, Math.min(100, progress)),
      stage,
      bots,
      status: jobStatus,
      header,
      pill,
      showTimer: live,
      expanded: false,
    };
  }
  function liveElapsedLabel() {
    const started = state.liveProgressStartedAt || 0;
    if (!started) return "0:00";
    const elapsedSec = Math.max(0, Math.floor((Date.now() - started) / 1000));
    return Math.floor(elapsedSec / 60) + ":" + String(elapsedSec % 60).padStart(2, "0");
  }
  function liveStepLabel(model) {
    if (state.uploadBusy) return "Uploading";
    const detail = String((model && model.stage) || "").toLowerCase();
    if (/render/.test(detail) || (model && model.progress >= 70)) return "Rendering";
    if (/cut|caption|edit/.test(detail) || (model && model.progress >= 30)) return "Cutting & Captions";
    if (model && model.live) return "Cutting & Captions";
    if (isAwaitingReply() || state.videoWorkActive) return "Uploading";
    return "";
  }
  function liveBotProgressHtml(thread) {
    const model = liveProgressModel(thread);
    const show = Boolean(model.live || isAwaitingReply() || state.uploadBusy || state.videoWorkActive);
    if (!show) return "";
    const step = liveStepLabel(model) || "Working";
    const open = Boolean(state.botDetailsOpen);
    const steps = LIVE_STEPS.map((label) => {
      const current = step === label;
      const done = (label === "Uploading" && step !== "Uploading")
        || (label === "Cutting & Captions" && step === "Rendering");
      return `<li class="${current ? "is-current" : ""}${done ? " is-done" : ""}">${escapeHtml(label)}</li>`;
    }).join("");
    const bots = open ? (model.bots || []).map((bot) => `<div class="studio-ops-bot-lane${model.live || state.uploadBusy ? " is-working" : ""}">
        <strong>${escapeHtml(bot.name)}</strong>
        <em>${escapeHtml(bot.role || MARKETING_BOT_LANES[bot.name] || "")}</em>
        <i>${escapeHtml(bot.status || "working")}</i>
      </div>`).join("") : "";
    return `<div class="studio-ops-live-progress${open ? " is-expanded" : ""}" id="studio-ops-live-progress">
      <button type="button" class="studio-ops-status-pill${model.live || state.uploadBusy ? " is-live" : ""}" id="studio-ops-live-toggle" aria-expanded="${open ? "true" : "false"}">
        <i></i><span>${escapeHtml(step)}${model.showTimer || state.uploadBusy ? " · " + escapeHtml(liveElapsedLabel()) : ""}</span>
        <em>${open ? "Hide bots" : "Watch bots"}</em>
      </button>
      <div class="studio-ops-live-drawer" id="studio-ops-live-drawer"${open ? "" : " hidden"}>
        <ol class="studio-ops-live-steps">${steps}</ol>
        ${open ? `<div class="studio-ops-bot-lanes">${bots}</div>` : ""}
      </div>
    </div>`;
  }
  function backgroundRenderPanel() {
    if (state.pointerBusy || chatRenderLocked()) return;
    renderPanel();
  }
  function clipStatusLabel(clip) {
    if (!clip || clip.id === GENERAL_CLIP_ID) return "";
    const status = String(clip.status || "").toLowerCase();
    const processing = String(clip.processingStatus || "").toLowerCase();
    if (status === "finished") return "Ready";
    if (status === "cutting" || processing === "bot_working") return "Cutting";
    return "Raw";
  }
  function clipPreviewUrl(clip) {
    if (!clip) return "";
    return clip.renderedUrl || clip.rawUrl || clip.url || "";
  }
  function rawVaultKind(clip) {
    if (!clip || clip.sample) return "";
    const mime = String(clip.mime || "").toLowerCase();
    const filename = String(clip.filename || "").toLowerCase();
    const storagePath = String(clip.storagePath || "");
    if (!storagePath.startsWith("raw/")) return "";
    if (mime.startsWith("image/") || filename.endsWith(".svg") || mime === "image/svg+xml") return "";
    if (mime.startsWith("audio/") || /\.(m4a|mp3|wav|aac|ogg|oga|flac)$/.test(filename)) return "audio";
    if (mime.startsWith("video/") || /\.(mp4|m4v|mov|qt|webm)$/.test(filename)) return "footage";
    return "";
  }
  function rawVaultClips() {
    const query = String(state.rawVaultQuery || "").trim().toLowerCase();
    const filter = state.rawVaultFilter || "all";
    return (state.rawVault && state.rawVault.length ? state.rawVault : (state.clips || [])).filter((clip) => {
      const kind = rawVaultKind(clip);
      if (!kind) return false;
      if (filter === "footage" && kind !== "footage") return false;
      if (filter === "audio" && kind !== "audio") return false;
      if (!query) return true;
      const hay = [clip.title, clip.filename].join(" ").toLowerCase();
      return hay.includes(query);
    }).slice().sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  }
  function rawClipUrl(clip) {
    return playableMediaUrl((clip && (clip.rawUrl || "")) || "");
  }
  function rawDownloadUrl(clip) {
    return rawClipUrl(clip);
  }
  function formatDuration(seconds) {
    const value = Number(seconds);
    if (!Number.isFinite(value) || value <= 0) return "";
    const whole = Math.round(value);
    const mins = Math.floor(whole / 60);
    const secs = String(whole % 60).padStart(2, "0");
    return mins + ":" + secs;
  }
  async function readAudioMeta(file) {
    const objectUrl = URL.createObjectURL(file);
    try {
      const audio = document.createElement("audio");
      audio.preload = "metadata";
      audio.src = objectUrl;
      await new Promise((resolve, reject) => {
        const timer = window.setTimeout(() => reject(new Error("timeout")), 8000);
        audio.onloadedmetadata = () => { window.clearTimeout(timer); resolve(); };
        audio.onerror = () => { window.clearTimeout(timer); reject(new Error("audio error")); };
      });
      const durationSec = Number.isFinite(audio.duration) ? Math.round(audio.duration * 100) / 100 : null;
      return { durationSec, width: null, height: null, thumbBase64: null };
    } catch {
      return { durationSec: null, width: null, height: null, thumbBase64: null };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }
  async function readVideoMeta(file) {
    const mime = String((file && file.type) || mimeFromFile(file) || "");
    if (mime.startsWith("audio/")) return readAudioMeta(file);
    if (!file || !mime.startsWith("video/")) {
      return { durationSec: null, width: null, height: null, thumbBase64: null };
    }
    const objectUrl = URL.createObjectURL(file);
    try {
      const video = document.createElement("video");
      video.preload = "metadata";
      video.muted = true;
      video.playsInline = true;
      video.src = objectUrl;
      await new Promise((resolve, reject) => {
        const timer = window.setTimeout(() => reject(new Error("timeout")), 8000);
        video.onloadedmetadata = () => { window.clearTimeout(timer); resolve(); };
        video.onerror = () => { window.clearTimeout(timer); reject(new Error("video error")); };
      });
      const durationSec = Number.isFinite(video.duration) ? Math.round(video.duration * 100) / 100 : null;
      const width = video.videoWidth || null;
      const height = video.videoHeight || null;
      let thumbBase64 = null;
      try {
        const seekVideo = (time) => new Promise((resolve) => {
          if (Math.abs((video.currentTime || 0) - time) < 0.001 && video.readyState >= 2) { resolve(); return; }
          const timer = window.setTimeout(() => resolve(), 4000);
          video.onseeked = () => { window.clearTimeout(timer); resolve(); };
          video.currentTime = time;
        });
        if (video.readyState < 2) {
          await new Promise((resolve) => {
            const timer = window.setTimeout(() => resolve(), 4000);
            video.onloadeddata = () => { window.clearTimeout(timer); resolve(); };
          });
        }
        await seekVideo(0);
        const drawThumb = () => {
          if (!(video.videoWidth > 0 && video.videoHeight > 0)) return null;
          const scale = Math.min(1, 480 / video.videoWidth);
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
          canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
          const ctx = canvas.getContext("2d");
          if (!ctx) return null;
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          return { canvas, ctx };
        };
        const frameIsDark = (drawn) => {
          if (!drawn) return false;
          const data = drawn.ctx.getImageData(0, 0, drawn.canvas.width, drawn.canvas.height).data;
          let sum = 0;
          const pixels = data.length / 4;
          for (let i = 0; i < data.length; i += 4) sum += (data[i] + data[i + 1] + data[i + 2]) / 3;
          return pixels > 0 && (sum / pixels) < 8;
        };
        let drawn = drawThumb();
        if (frameIsDark(drawn)) {
          await seekVideo(0.1);
          drawn = drawThumb() || drawn;
        }
        if (drawn) thumbBase64 = drawn.canvas.toDataURL("image/jpeg", 0.8);
      } catch { /* thumbnail is optional */ }
      return { durationSec, width, height, thumbBase64 };
    } catch {
      return { durationSec: null, width: null, height: null, thumbBase64: null };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }
  function putWithProgress(url, file, mime, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", url);
      xhr.setRequestHeader("content-type", mime);
      xhr.setRequestHeader("x-upsert", "true");
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && typeof onProgress === "function") {
          onProgress(Math.round((ev.loaded / ev.total) * 100));
        }
      };
      xhr.timeout = 10 * 60 * 1000;
      xhr.onload = () => {
        if (xhr.status === 413) {
          reject(new Error("That video is too large for storage. Use a clip under 50 MB."));
          return;
        }
        resolve(xhr.status >= 200 && xhr.status < 300);
      };
      xhr.onerror = () => reject(new Error("Direct upload to storage failed. Please try a file under 50 MB."));
      xhr.ontimeout = () => reject(new Error("Upload timed out. Try the clip again on a stronger connection."));
      xhr.send(file);
    });
  }
  function setChatUploadUi(status, error) {
    state.uploadStatus = status || "";
    if (typeof error === "string") state.attachError = error;
    const statusEl = document.getElementById("studio-ops-upload-status");
    if (statusEl) statusEl.textContent = state.uploadStatus;
    const errorEl = document.getElementById("studio-ops-attach-error");
    if (errorEl) {
      errorEl.hidden = !state.attachError;
      errorEl.textContent = state.attachError || "";
    }
  }
  function refreshChatPanel() {
    const panel = document.getElementById("studio-ops-panel");
    if (panel) panel.dataset.sig = "";
    renderPanel();
  }
  function platformLabel(id) {
    return (PLATFORMS.find((p) => p.id === id) || {}).label || id;
  }
  function missingTargetsFor(groupId, platforms) {
    const group = state.socials?.groups?.[groupId] || {};
    return platforms.filter((platform) => {
      const row = (group.platforms && group.platforms[platform]) || {};
      return !String(row.handle || "").trim() && !String(row.url || "").trim();
    });
  }
  function postStatusText(post) {
    if (post.statusLabel) return post.statusLabel;
    const bot = post.assignedBot || post.botName || "bot";
    if (post.status === "dispatch_failed") return "Dispatch failed: " + (post.dispatchError || "unknown error");
    if (post.status === "dispatched") return "Dispatched to " + bot;
    if (post.status === "scheduled") return post.dispatchStatus === "dispatched" ? "Scheduled · Dispatched to " + bot : "Scheduled";
    if (post.needsWebhook || post.status === "queued") return post.needsWebhook ? "Queued (no webhook yet)" : "Queued";
    return post.status || "queued";
  }
  function canRetryPost(post) {
    return post && (post.status === "queued" || post.status === "dispatch_failed" || post.needsWebhook || post.dispatchStatus === "queued" || post.dispatchStatus === "dispatch_failed");
  }
  function rememberChatClip() {
    saveJson(LS_CHAT_CLIP, { id: state.chatClipId || GENERAL_CLIP_ID, title: state.chatClipTitle || GENERAL_CLIP_TITLE });
  }
  function ensureClip() {
    const clips = chatClips();
    const libraryReady = Array.isArray(state.clips) && state.clips.length > 0;
    if (!state.chatClipId) {
      state.chatClipId = GENERAL_CLIP_ID;
      state.chatClipTitle = GENERAL_CLIP_TITLE;
    } else if (libraryReady && !clips.some((c) => c.id === state.chatClipId || c.workspaceId === state.chatClipId)) {
      state.chatClipId = GENERAL_CLIP_ID;
      state.chatClipTitle = GENERAL_CLIP_TITLE;
    } else {
      const match = clips.find((c) => c.id === state.chatClipId || c.workspaceId === state.chatClipId);
      if (match) {
        state.chatClipId = match.id;
        state.chatClipTitle = match.title;
      }
    }
    return clips;
  }
  function postClips() {
    const clips = collectClips();
    return [{ id: TEXT_POST_ID, title: "Text / link post" }, ...clips];
  }
  function newestReadyClip(clips) {
    const list = Array.isArray(clips) ? clips : collectClips({ allowEmpty: true });
    const ready = list.filter((clip) => clip && clip.id !== TEXT_POST_ID && (clipStatusLabel(clip) === "Ready" || clip.renderedUrl));
    const pool = ready.length ? ready : list.filter((clip) => clip && clip.id !== TEXT_POST_ID);
    return pool.slice().sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))[0] || null;
  }
  function ensurePostClip() {
    const clips = postClips();
    if (state.postClipId && !clips.some((c) => c.id === state.postClipId)) {
      state.postClipId = "";
      state.postClipTitle = "";
    }
    return clips;
  }
  function postAccountLabel(groupId) {
    if (groupId === "bci") return "BCI Company";
    if (groupId === "joe") return "Joe";
    if (groupId === "samuel") return "Samuel";
    if (groupId === "casey") return "Casey";
    return (GROUPS.find((g) => g.id === groupId) || {}).label || "Account";
  }
  function clipAlreadyPosted(clip) {
    if (!clip) return false;
    return (state.posts || []).some((post) => {
      const status = String(post.status || post.dispatchStatus || "").toLowerCase();
      const active = ["queued", "scheduled", "dispatched", "posted"].includes(status) || Boolean(post.scheduledFor || post.scheduledAt);
      if (!active) return false;
      const postClip = String(post.clipId || "");
      return postClip === clip.id || postClip === clip.workspaceId || clipIdFromTitle(post.clipTitle) === clip.id;
    });
  }
  function unpostedPostClips() {
    return collectClips({ allowEmpty: true }).filter((clip) => clip && clip.id !== TEXT_POST_ID && !clipAlreadyPosted(clip));
  }
  function clipByAnyId(id) {
    const key = String(id || "").trim();
    if (!key) return null;
    return collectClips({ allowEmpty: true }).find((clip) => clip.id === key || clip.workspaceId === key || clipIdFromTitle(clip.title) === key)
      || (state.rawVault || []).find((clip) => clip.id === key || clip.workspaceId === key || clipIdFromTitle(clip.title) === key)
      || null;
  }
  function videoUrlForClip(clip) {
    if (!clip) return "";
    return clip.renderedUrl || clip.rawUrl || clip.url || "";
  }
  function downloadUrlForClip(clip, fallback) {
    if (clip && clip.downloadUrl) return clip.downloadUrl;
    return fallback || videoUrlForClip(clip);
  }
  function stableMediaKey(url) {
    const raw = String(url || "").trim();
    if (!raw) return "";
    try {
      const parsed = new URL(raw, location.href);
      return parsed.origin + parsed.pathname;
    } catch {
      return raw.split("#")[0].split("?")[0];
    }
  }
  function playableMediaUrl(url) {
    const raw = String(url || "").trim();
    if (!raw) return "";
    if (/^(https?:|blob:|data:)/i.test(raw)) return raw;
    if (raw.startsWith("//")) return location.protocol + raw;
    if (/^\/api\/(?:bot\/)?clips\//i.test(raw)) return "";
    if (raw.startsWith("/")) return raw;
    return "";
  }
  function threadSignature(thread) {
    return (Array.isArray(thread) ? thread : []).map((msg) => [
      (msg && msg.id) || "",
      (msg && msg.role) || "",
      (msg && msg.message) || "",
      (msg && msg.videoClipId) || "",
      (msg && Array.isArray(msg.clips) ? msg.clips.map((clip) => clip && clip.id).join(",") : ""),
      (msg && msg.mime) || "",
      stableMediaKey(msg && (msg.videoUrl || msg.editedUrl) || ""),
      (msg && msg.caption) || "",
      (msg && msg.createdAt) || "",
      (msg && msg.status) || "",
    ].join("\u001f")).join("\u001e");
  }
  function threadNearBottom(threadEl) {
    if (!threadEl) return true;
    return (threadEl.scrollHeight - threadEl.scrollTop - threadEl.clientHeight) <= 64;
  }
  function chatRenderLocked() {
    return Boolean(state.phonePreview);
  }
  function mimeFromMediaUrl(url) {
    const value = String(url || "").toLowerCase();
    if (/\.(jpe?g)(\?|#|$)/.test(value)) return "image/jpeg";
    if (/\.png(\?|#|$)/.test(value)) return "image/png";
    if (/\.webp(\?|#|$)/.test(value)) return "image/webp";
    if (/\.gif(\?|#|$)/.test(value)) return "image/gif";
    if (/\.(mp4|m4v)(\?|#|$)/.test(value)) return "video/mp4";
    if (/\.webm(\?|#|$)/.test(value)) return "video/webm";
    if (/\.mov(\?|#|$)/.test(value)) return "video/quicktime";
    return "";
  }
  function mediaExt(mime, fallback) {
    const type = String(mime || "");
    if (type === "image/png") return "png";
    if (type === "image/webp") return "webp";
    if (type === "image/gif") return "gif";
    if (type.startsWith("image/")) return "jpg";
    if (type === "video/webm") return "webm";
    if (type === "video/quicktime") return "mov";
    return fallback || "mp4";
  }
  function messageVideo(msg) {
    const videos = messageVideos(msg);
    return videos[0] || null;
  }
  function clipCardFromMessage(msg, extra) {
    const clipId = (extra && extra.id) || (msg && msg.videoClipId) || "";
    const clip = clipByAnyId(clipId);
    const live = playableMediaUrl(videoUrlForClip(clip));
    const stored = playableMediaUrl((extra && extra.videoUrl) || (msg && (msg.videoUrl || msg.editedUrl)) || "");
    const url = live || stored;
    if (!url) return null;
    const mime = (clip && clip.mime) || (extra && extra.mime) || (msg && msg.mime) || mimeFromMediaUrl(url) || mimeFromMediaUrl(clip && clip.filename) || "";
    return {
      url,
      downloadUrl: playableMediaUrl(downloadUrlForClip(clip, url)) || url,
      caption: (extra && extra.caption) || (msg && msg.caption) || "",
      title: (clip && clip.title) || (extra && extra.title) || (msg && msg.clipTitle) || (String(mime).startsWith("image/") ? "Photo" : "Video"),
      mime,
      clipId: (clip && (clip.workspaceId || clip.id)) || clipId,
    };
  }
  function messageVideos(msg) {
    if (!msg) return [];
    const extras = Array.isArray(msg.clips) ? msg.clips.filter((clip) => clip && (clip.id || clip.videoUrl)) : [];
    if (extras.length) {
      return extras.map((clip) => clipCardFromMessage(msg, clip)).filter(Boolean);
    }
    const single = clipCardFromMessage(msg);
    return single ? [single] : [];
  }
  function videoCardHtml(video, opts) {
    if (!video || !video.url) return "";
    const compact = opts && opts.compact;
    const mime = String(video.mime || mimeFromMediaUrl(video.url) || "");
    const isImage = mime.startsWith("image/");
    const media = isImage
      ? `<img class="studio-ops-video-media" src="${escapeAttr(video.url)}" alt="${escapeAttr(video.title || "Photo")}">`
      : `<video class="studio-ops-video-media" src="${escapeAttr(video.url)}" playsinline muted preload="auto" controlslist="nofullscreen"></video>`;
    const downloadName = (video.title || (isImage ? "photo" : "video")) + "." + mediaExt(mime, isImage ? "jpg" : "mp4");
    return `<div class="studio-ops-video-card${compact ? " is-compact" : ""}${isImage ? " is-image" : ""}" data-phone-preview="${escapeAttr(video.url)}" data-phone-download="${escapeAttr(video.downloadUrl || video.url)}" data-phone-title="${escapeAttr(video.title || (isImage ? "Photo" : "Video"))}" data-phone-mime="${escapeAttr(mime)}" data-phone-clip="${escapeAttr(video.clipId || "")}">
      <div class="studio-ops-video-hit" data-phone-open role="button" tabindex="0" aria-label="${isImage ? "Open photo" : "Watch video"}">
        ${media}
        ${isImage ? "" : `<span class="studio-ops-video-play" aria-hidden="true">▶</span>`}
      </div>
      ${video.caption ? `<p class="studio-ops-video-caption">${escapeHtml(video.caption)}</p>` : ""}
      <div class="studio-ops-video-actions">
        <button type="button" class="ghost studio-ops-watch" data-phone-open>${isImage ? "Open preview" : "Watch in Phone View"}</button>
        <a class="ghost studio-ops-watch" href="${escapeAttr(video.downloadUrl || video.url)}" download="${escapeAttr(downloadName)}">${isImage ? "Download" : "Download MP4"}</a>
      </div>
    </div>`;
  }
  function phonePreviewHtml() {
    const preview = state.phonePreview;
    if (!preview) return "";
    const isImage = String(preview.mime || "").startsWith("image/");
    let media = `<div class="studio-ops-phone-status">Loading video…</div>`;
    if (preview.error) {
      media = `<div class="studio-ops-phone-status is-error">${escapeHtml(preview.error)}<button type="button" class="ghost studio-ops-watch" data-phone-retry>Retry</button></div>`;
    } else if (!preview.loading && preview.url) {
      media = isImage
        ? `<img class="studio-ops-phone-media" src="${escapeAttr(preview.url)}" alt="${escapeAttr(preview.title || "Video")}">`
        : `<video class="studio-ops-phone-media" src="${escapeAttr(preview.url)}" controls playsinline preload="metadata" controlslist="nofullscreen"></video>`;
    }
    const download = preview.url
      ? `<a class="ghost studio-ops-watch" href="${escapeAttr(preview.downloadUrl || preview.url)}" download="${escapeAttr((preview.title || (isImage ? "photo" : "video")) + "." + mediaExt(preview.mime, isImage ? "jpg" : "mp4"))}">${isImage ? "Download" : "Download MP4"}</a>`
      : "";
    const clip = clipByAnyId(preview.clipId || "") || { id: preview.clipId, title: preview.title, caption: preview.caption };
    const captionEditor = preview.clipId
      ? `<div class="studio-ops-phone-caption studio-ops-card-caption" data-caption-clip="${escapeAttr(preview.clipId)}">
          <label class="meta">Caption / Description
            <textarea id="studio-ops-phone-caption" data-caption-input="${escapeAttr(preview.clipId)}" rows="3">${escapeHtml(clipCaptionValue(clip))}</textarea>
          </label>
          <div class="studio-ops-caption-actions">
            <button type="button" class="amber-btn studio-ops-caption-save" data-caption-save="${escapeAttr(preview.clipId)}">Save</button>
            <span class="meta studio-ops-caption-note">${escapeHtml(state.clipCaptionNote || "")}</span>
          </div>
        </div>`
      : "";
    const editBtn = preview.clipId
      ? `<button type="button" class="amber-btn studio-ops-edit-video" data-edit-video="${escapeAttr(preview.clipId)}">Edit Video</button>`
      : "";
    return `<div class="studio-ops-phone-modal" id="studio-ops-phone-modal" role="dialog" aria-modal="true" aria-label="Phone preview">
      <div class="studio-ops-phone-backdrop" data-phone-close></div>
      <div class="studio-ops-phone-dialog">
        <button type="button" class="studio-ops-phone-close" data-phone-close aria-label="Close phone preview">×</button>
        <div class="studio-ops-phone-frame">${media}</div>
        ${captionEditor}
        <div class="studio-ops-phone-actions">${editBtn}${download}</div>
      </div>
    </div>`;
  }
  function previewFromCard(card) {
    const clipId = (card && card.getAttribute && (card.getAttribute("data-phone-clip") || card.getAttribute("data-clip-id"))) || "";
    const clip = clipByAnyId(clipId) || clipFromStudioCard(card);
    const wantsRaw = Boolean(card && card.getAttribute && card.getAttribute("data-phone-raw") === "1");
    const live = wantsRaw ? rawClipUrl(clip) : playableMediaUrl(videoUrlForClip(clip));
    const stored = playableMediaUrl((card && card.getAttribute && card.getAttribute("data-phone-preview")) || "");
    const url = wantsRaw ? (stored || live) : (live || stored);
    const downloadUrl = playableMediaUrl((card && card.getAttribute && card.getAttribute("data-phone-download")) || "")
      || playableMediaUrl(downloadUrlForClip(clip, url))
      || url;
    return {
      url,
      downloadUrl,
      title: (card && card.getAttribute && card.getAttribute("data-phone-title")) || (clip && clip.title) || "Video",
      mime: (card && card.getAttribute && card.getAttribute("data-phone-mime")) || (clip && clip.mime) || "",
      clipId: (clip && (clip.workspaceId || clip.id)) || clipId || "",
      caption: clipCaptionValue(clip),
      variant: wantsRaw ? "raw" : ((clip && clip.renderedUrl) ? "rendered" : "raw"),
    };
  }
  function clipFromStudioCard(card) {
    if (!card) return null;
    const title = ((card.querySelector && card.querySelector("strong") && card.querySelector("strong").textContent) || card.getAttribute("aria-label") || "").trim();
    if (!title) return selectedClipFromCard(card);
    return collectClips({ allowEmpty: true }).find((clip) => clip.title.toLowerCase() === title.toLowerCase()) || selectedClipFromCard(card);
  }
  function closePhonePreview() {
    const wasOpen = Boolean(state.phonePreview);
    state.phonePreview = null;
    const modal = document.getElementById("studio-ops-phone-modal");
    if (modal) modal.remove();
    document.body.classList.remove("studio-ops-phone-open");
    if (wasOpen && (state.view === "chat" || state.view === "post" || state.view === "vault")) renderPanel();
  }
  function mountPhonePreview() {
    const existing = document.getElementById("studio-ops-phone-modal");
    const existingCaption = existing && existing.querySelector("#studio-ops-phone-caption");
    if (existingCaption) {
      rememberClipCaption(existingCaption.getAttribute("data-caption-input"), existingCaption.value, document.activeElement === existingCaption || state.clipCaptionDirty[existingCaption.getAttribute("data-caption-input")]);
      state.phoneCaptionFocus = document.activeElement === existingCaption;
    }
    if (existing) existing.remove();
    if (!state.phonePreview) return;
    document.body.insertAdjacentHTML("beforeend", phonePreviewHtml());
    document.body.classList.add("studio-ops-phone-open");
    const modal = document.getElementById("studio-ops-phone-modal");
    if (!modal) return;
    modal.querySelectorAll("[data-phone-close]").forEach((el) => el.addEventListener("click", closePhonePreview));
    const retry = modal.querySelector("[data-phone-retry]");
    if (retry) retry.addEventListener("click", () => { void loadPhonePreviewMedia(state.phonePreview && state.phonePreview.source); });
    bindCaptionEditor(modal);
    modal.querySelectorAll("[data-edit-video]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const clip = clipByAnyId(btn.getAttribute("data-edit-video") || "") || {
          id: btn.getAttribute("data-edit-video") || "",
          title: (state.phonePreview && state.phonePreview.title) || "",
        };
        closePhonePreview();
        openChatForClip(clip);
      });
    });
    const captionField = modal.querySelector("#studio-ops-phone-caption");
    const closeBtn = modal.querySelector(".studio-ops-phone-close");
    if (captionField && state.phoneCaptionFocus) {
      captionField.focus();
      state.phoneCaptionFocus = false;
    } else if (closeBtn && !captionEditorBusy()) closeBtn.focus();
    const media = modal.querySelector("video");
    if (media) {
      media.muted = false;
      media.addEventListener("fullscreenchange", () => {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      });
      media.addEventListener("error", () => {
        if (!state.phonePreview || state.phonePreview.loading) return;
        state.phonePreview = {
          ...state.phonePreview,
          loading: false,
          error: "This video could not be played. The file may be missing, or the link expired.",
        };
        mountPhonePreview();
      });
      void media.play().catch(() => {});
    }
  }
  async function fetchFreshPlayback(source) {
    const params = new URLSearchParams();
    if (source && source.clipId) params.set("clipId", source.clipId);
    if (source && source.url) params.set("url", source.url);
    if (source && source.variant) params.set("variant", source.variant);
    const data = await api("/api/playback-url?" + params.toString());
    if (!data || !data.url) throw new Error((data && data.error) || "Video file not found");
    return data;
  }
  async function loadPhonePreviewMedia(source) {
    if (!source) return;
    const existing = playableMediaUrl((source && source.url) || "");
    state.phonePreview = {
      ...(state.phonePreview || {}),
      ...source,
      source,
      url: existing || (source && source.url) || "",
      loading: !existing,
      error: "",
    };
    mountPhonePreview();
    try {
      const fresh = await fetchFreshPlayback(source);
      if (!state.phonePreview) return;
      state.phonePreview = {
        ...source,
        source,
        url: fresh.url,
        downloadUrl: fresh.downloadUrl || fresh.url,
        title: fresh.title || source.title || "Video",
        mime: fresh.mime || source.mime || "",
        clipId: fresh.clipId || source.clipId || "",
        loading: false,
        error: "",
      };
      mountPhonePreview();
    } catch (err) {
      if (!state.phonePreview) return;
      const fallback = playableMediaUrl(source.url || "");
      if (fallback && !/storage\/v1\/object\/sign\//i.test(fallback)) {
        state.phonePreview = {
          ...source,
          source,
          url: fallback,
          downloadUrl: source.downloadUrl || fallback,
          loading: false,
          error: "",
        };
        mountPhonePreview();
        return;
      }
      state.phonePreview = {
        ...source,
        source,
        url: "",
        loading: false,
        error: (err && err.message) || "Video file not found",
      };
      mountPhonePreview();
    }
  }
  function openPhonePreview(card) {
    const source = card && card.getAttribute ? previewFromCard(card) : card;
    if (!source || (!source.url && !source.clipId)) {
      state.phonePreview = {
        title: (source && source.title) || "Video",
        loading: false,
        error: "Video file not found",
        source: source || {},
      };
      mountPhonePreview();
      return;
    }
    void loadPhonePreviewMedia(source);
  }
  function bindPhonePreview(host) {
    const root = host || document;
    if (root.dataset && root.dataset.phoneBound === "1") return;
    if (root.dataset) root.dataset.phoneBound = "1";
    root.addEventListener("click", (e) => {
      const opener = e.target.closest && e.target.closest("[data-phone-open]");
      if (!opener || (root !== document && root !== document.documentElement && !root.contains(opener))) return;
      const card = opener.closest("[data-phone-preview]") || opener;
      if (!card) return;
      e.preventDefault();
      e.stopPropagation();
      openPhonePreview(card);
    });
    root.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const opener = e.target.closest && e.target.closest("[data-phone-open]");
      if (!opener || opener.tagName === "BUTTON" || (root !== document && root !== document.documentElement && !root.contains(opener))) return;
      const card = opener.closest("[data-phone-preview]") || opener;
      if (!card) return;
      e.preventDefault();
      openPhonePreview(card);
    });
  }
  function studioWatchCardFromEvent(e) {
    if (!e.target || !e.target.closest) return null;
    if (e.target.closest(".studio-ops-chat-this, .studio-ops-post-this, .studio-ops-watch-this, .studio-ops-edit-video, .studio-ops-card-caption, .studio-ops-caption-save, a, select, input, textarea, label")) return null;
    const card = e.target.closest(".library-mosaic .library-card, .library-grid .library-card, .ingest-layout .clip-row, .ingest-layout .mini-card, .cutting-layout .cut-card, .cutting-layout .clip-slot, .desk-preview");
    const nestedButton = e.target.closest("button");
    if (nestedButton && nestedButton !== card) return null;
    return card;
  }
  function bindStudioWatchClicks() {
    if (document.documentElement.dataset.studioWatchBound === "1") return;
    document.documentElement.dataset.studioWatchBound = "1";
    bindPhonePreview(document.documentElement);
    document.addEventListener("click", (e) => {
      const card = studioWatchCardFromEvent(e);
      if (!card) return;
      const clip = clipFromStudioCard(card);
      if (!clip && !card.querySelector("video, img, .clip-row-thumb") && !(card.getAttribute("aria-label") || "").trim()) return;
      e.preventDefault();
      e.stopPropagation();
      openPhonePreview({
        url: videoUrlForClip(clip) || "",
        downloadUrl: downloadUrlForClip(clip, videoUrlForClip(clip)),
        title: (clip && clip.title) || "Video",
        mime: (clip && clip.mime) || "",
        clipId: (clip && (clip.workspaceId || clip.id)) || "",
        variant: clip && clip.renderedUrl ? "rendered" : "raw",
        caption: clipCaptionValue(clip),
      });
    }, true);
  }
  function injectWatchButtons() {
    const cards = document.querySelectorAll(".library-mosaic .library-card, .library-grid .library-card, .ingest-layout .clip-row, .cutting-layout .cut-card");
    cards.forEach((card) => {
      if (card.hidden || card.style.visibility === "hidden" || card.style.display === "none") return;
      if (card.querySelector(".studio-ops-watch-this")) return;
      const clip = clipFromStudioCard(card);
      if (!clip && !card.querySelector("video, img, .clip-row-thumb")) return;
      card.appendChild(makeCardAction("studio-ops-watch studio-ops-watch-this", "Watch", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        openPhonePreview({
          url: videoUrlForClip(clip) || "",
          downloadUrl: downloadUrlForClip(clip, videoUrlForClip(clip)),
          title: (clip && clip.title) || ((card.querySelector("strong") && card.querySelector("strong").textContent) || "Video"),
          mime: (clip && clip.mime) || "",
          clipId: (clip && (clip.workspaceId || clip.id)) || "",
          variant: clip && clip.renderedUrl ? "rendered" : "raw",
          caption: clipCaptionValue(clip),
        });
      }));
    });
    const desk = document.querySelector(".desk-preview");
    if (desk && !desk.querySelector(".studio-ops-watch-this") && desk.querySelector("video, img")) {
      const clip = collectClips({ allowEmpty: true }).find((item) => item && (item.renderedUrl || item.rawUrl || item.url)) || null;
      const selectedTitle = ((document.querySelector(".panel.desk h3, .cutting-layout .panel h3") || {}).textContent || "").trim();
      const selected = collectClips({ allowEmpty: true }).find((item) => item.title && selectedTitle && item.title.toLowerCase() === selectedTitle.toLowerCase()) || clip;
      desk.appendChild(makeCardAction("studio-ops-watch studio-ops-watch-this", "Watch in Phone View", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        openPhonePreview({
          url: videoUrlForClip(selected) || "",
          downloadUrl: downloadUrlForClip(selected, videoUrlForClip(selected)),
          title: (selected && selected.title) || "Video",
          mime: (selected && selected.mime) || "",
          clipId: (selected && (selected.workspaceId || selected.id)) || "",
          variant: selected && selected.renderedUrl ? "rendered" : "raw",
          caption: clipCaptionValue(selected),
        });
      }));
    }
  }

  function injectClipCaptionEditors() {
    document.querySelectorAll(".library-card > .studio-ops-card-caption, .cut-card > .studio-ops-card-caption, .clip-row > .studio-ops-card-caption").forEach((box) => box.remove());
  }

  function prefetchStudioMedia(workspace) {
    const clips = []
      .concat(Array.isArray(workspace && workspace.clips) ? workspace.clips : [])
      .concat(Array.isArray(workspace && workspace.rawVault) ? workspace.rawVault : [])
      .slice(0, 8);
    clips.forEach((clip) => {
      const thumb = clip && (clip.thumb_url || clip.thumbUrl);
      if (thumb) {
        const img = new Image();
        img.decoding = "async";
        img.src = thumb;
      }
      const media = clip && (clip.rendered_url || clip.raw_url || clip.renderedUrl || clip.rawUrl);
      if (media) {
        const link = document.createElement("link");
        link.rel = "prefetch";
        link.href = media;
        document.head.appendChild(link);
      }
    });
  }

  async function hydrate() {
    if (!document.querySelector(".studio")) return;
    if (!tokenFromSession()) return;
    const [studioResult, workspaceResult] = await Promise.allSettled([
      api("/api/studio/state"),
      api("/api/workspace"),
    ]);
    if (studioResult.status === "fulfilled") {
      const data = studioResult.value;
      if (data.socials && !socialsEditorBusy()) { state.socials = normalizeSocials(data.socials); saveJson(LS_SOCIALS, state.socials); }
      if (Array.isArray(data.posts)) { state.posts = data.posts; saveJson(LS_POSTS, state.posts); }
      if (data.edits) { state.edits = mergeChatEdits(state.edits, data.edits); saveJson(LS_EDITS, state.edits); }
      if (Array.isArray(data.bots) && data.bots.length) state.bots = filterMarketingBotNames(data.bots);
      if (data.botBridge) state.botBridge = data.botBridge;
      if (Array.isArray(data.jobs)) state.botJobs = data.jobs;
      if (data.me) state.me = data.me;
      if (!state.botBridge) {
        try {
          const socials = await api("/api/studio/socials");
          if (socials.botBridge) state.botBridge = socials.botBridge;
        } catch { /* state payload is enough when present */ }
      }
    } else {
      try {
        const me = await api("/api/me");
        state.me = me;
      } catch { /* local fallback */ }
    }
    if (workspaceResult.status === "fulfilled") {
      applyWorkspacePayload(workspaceResult.value, { keepCaptionDrafts: true });
      prefetchStudioMedia(workspaceResult.value);
    }
    if (!(studioResult.status === "fulfilled" && studioResult.value && studioResult.value.edits)) {
      try {
        const edits = await api("/api/studio/edits");
        if (edits.edits) { state.edits = mergeChatEdits(state.edits, edits.edits); saveJson(LS_EDITS, state.edits); }
      } catch { /* shared history stays on the last local copy */ }
    }
  }

  function setOpsView(view, clip) {
    if (view !== state.view) state.notice = "";
    if (view !== "chat") state.botDetailsOpen = false;
    state.view = view;
    if (clip && clip.id) {
      state.postClipId = clip.id;
      state.postClipTitle = clip.title || clip.id;
      state.chatClipId = clip.id;
      state.chatClipTitle = clip.title || clip.id;
      rememberChatClip();
    }
    const stage = document.querySelector(".stage");
    if (!stage) return;
    if (view) stage.classList.add("studio-ops-open");
    else stage.classList.remove("studio-ops-open");
    document.querySelectorAll(".sidebar .nav-btn").forEach((btn) => {
      if (btn.id === NAV_SOCIALS) btn.classList.toggle("active", view === "socials");
      if (btn.id === NAV_POST) btn.classList.toggle("active", view === "post");
      if (btn.id === NAV_CHAT) btn.classList.toggle("active", view === "chat");
      if (btn.id === NAV_VAULT) btn.classList.toggle("active", view === "vault");
      if (view && btn.id !== NAV_SOCIALS && btn.id !== NAV_POST && btn.id !== NAV_CHAT && btn.id !== NAV_VAULT) btn.classList.remove("active");
    });
    const headerBtn = document.getElementById(HEADER_POST);
    if (headerBtn) headerBtn.classList.toggle("is-active", view === "post");
    const headerChat = document.getElementById(HEADER_CHAT);
    if (headerChat) headerChat.classList.toggle("is-active", view === "chat");
    const headerSocials = document.getElementById(HEADER_SOCIALS);
    if (headerSocials) headerSocials.classList.toggle("is-active", view === "socials");
    const headerVault = document.getElementById(HEADER_VAULT);
    if (headerVault) headerVault.classList.toggle("is-active", view === "vault");
    const panel = document.getElementById("studio-ops-panel");
    if (panel) panel.dataset.sig = "";
    const chat = document.getElementById("studio-ops-chat");
    if (chat) chat.dataset.sig = "";
    renderPanel();
    renderChat();
    injectPostThisVideo();
    if (view === "chat") {
      state.stickChatBottom = true;
      void refreshChatHistory();
      startLiveProgress();
    } else {
      stopLiveProgress();
    }
  }

  function injectNav() {
    const sidebar = document.querySelector(".sidebar");
    if (!sidebar) return;
    if (!document.getElementById(NAV_WRAP)) {
      const wrap = document.createElement("div");
      wrap.id = NAV_WRAP;
      wrap.className = "studio-ops-nav-wrap";
      const label = document.createElement("div");
      label.className = "studio-ops-nav-label";
      label.id = "studio-ops-nav-label";
      label.textContent = "Studio tools";
      const post = document.createElement("button");
      post.type = "button";
      post.id = NAV_POST;
      post.className = "nav-btn studio-ops-nav-post";
      post.innerHTML = "Post &amp; Schedule";
      post.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); setOpsView("post"); });
      const socials = document.createElement("button");
      socials.type = "button";
      socials.id = NAV_SOCIALS;
      socials.className = "nav-btn studio-ops-nav-socials";
      socials.innerHTML = "Socials &amp; Bots";
      socials.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); setOpsView("socials"); });
      const vault = document.createElement("button");
      vault.type = "button";
      vault.id = NAV_VAULT;
      vault.className = "nav-btn studio-ops-nav-vault";
      vault.innerHTML = "Raw Vault";
      vault.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); setOpsView("vault"); });
      const chat = document.createElement("button");
      chat.type = "button";
      chat.id = NAV_CHAT;
      chat.className = "nav-btn studio-ops-nav-chat";
      chat.innerHTML = "Video Edit Chat";
      chat.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); setOpsView("chat"); });
      wrap.appendChild(label);
      wrap.appendChild(vault);
      wrap.appendChild(chat);
      wrap.appendChild(post);
      wrap.appendChild(socials);
      const heading = sidebar.querySelector("h2");
      if (heading && heading.nextSibling) sidebar.insertBefore(wrap, heading.nextSibling);
      else if (heading) heading.after(wrap);
      else sidebar.insertBefore(wrap, sidebar.firstChild);
    } else if (!document.getElementById(NAV_CHAT)) {
      const wrap = document.getElementById(NAV_WRAP);
      const chat = document.createElement("button");
      chat.type = "button";
      chat.id = NAV_CHAT;
      chat.className = "nav-btn studio-ops-nav-chat";
      chat.innerHTML = "Video Edit Chat";
      chat.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); setOpsView("chat"); });
      const post = document.getElementById(NAV_POST);
      if (post && post.parentNode === wrap) wrap.insertBefore(chat, post);
      else wrap.appendChild(chat);
    }
    if (!document.getElementById(NAV_VAULT)) {
      const wrap = document.getElementById(NAV_WRAP);
      const vault = document.createElement("button");
      vault.type = "button";
      vault.id = NAV_VAULT;
      vault.className = "nav-btn studio-ops-nav-vault";
      vault.innerHTML = "Raw Vault";
      vault.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); setOpsView("vault"); });
      const chat = document.getElementById(NAV_CHAT);
      if (chat && chat.parentNode === wrap) wrap.insertBefore(vault, chat);
      else wrap.appendChild(vault);
    }
    if (state.view) {
      const socials = document.getElementById(NAV_SOCIALS);
      const post = document.getElementById(NAV_POST);
      const chat = document.getElementById(NAV_CHAT);
      const vault = document.getElementById(NAV_VAULT);
      if (socials) socials.classList.toggle("active", state.view === "socials");
      if (post) post.classList.toggle("active", state.view === "post");
      if (chat) chat.classList.toggle("active", state.view === "chat");
      if (vault) vault.classList.toggle("active", state.view === "vault");
    }
  }

  function placeHeaderButton(parent, button, after) {
    if (!parent || !button) return;
    if (after && after.parentNode === parent) parent.insertBefore(button, after.nextSibling);
    else parent.insertBefore(button, parent.firstChild);
  }
  function injectHeaderPost() {
    const topbar = document.querySelector(".topbar");
    if (!topbar) return;
    const topRight = topbar.querySelector(".top-right") || topbar;
    if (!document.getElementById(HEADER_VAULT)) {
      const vaultBtn = document.createElement("button");
      vaultBtn.type = "button";
      vaultBtn.id = HEADER_VAULT;
      vaultBtn.className = "amber-btn studio-ops-header-vault";
      vaultBtn.textContent = "Raw Vault";
      vaultBtn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); setOpsView("vault"); });
      topRight.insertBefore(vaultBtn, topRight.firstChild);
    }
    if (!document.getElementById(HEADER_CHAT)) {
      const chatBtn = document.createElement("button");
      chatBtn.type = "button";
      chatBtn.id = HEADER_CHAT;
      chatBtn.className = "amber-btn studio-ops-header-chat";
      chatBtn.textContent = "Video Edit Chat";
      chatBtn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); setOpsView("chat"); });
      placeHeaderButton(topRight, chatBtn, document.getElementById(HEADER_VAULT));
    }
    if (!document.getElementById(HEADER_POST)) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.id = HEADER_POST;
      btn.className = "amber-btn studio-ops-header-post";
      btn.textContent = "Post & Schedule";
      btn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); setOpsView("post"); });
      placeHeaderButton(topRight, btn, document.getElementById(HEADER_CHAT));
    }
    if (!document.getElementById(HEADER_SOCIALS)) {
      const socialsBtn = document.createElement("button");
      socialsBtn.type = "button";
      socialsBtn.id = HEADER_SOCIALS;
      socialsBtn.className = "ghost studio-ops-header-socials";
      socialsBtn.textContent = "Socials & Bots";
      socialsBtn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); setOpsView("socials"); });
      placeHeaderButton(topRight, socialsBtn, document.getElementById(HEADER_POST));
    }
  }

  function selectedClipFromCard(card) {
    const title = ((card && card.querySelector("strong") && card.querySelector("strong").textContent) || "").trim();
    if (!title) return null;
    return collectClips({ allowEmpty: true }).find((clip) => clip.title.toLowerCase() === title.toLowerCase())
      || { id: clipIdFromTitle(title), title };
  }

  function openPostForClip(clip) {
    const chosen = clip || (() => {
      const clips = collectClips();
      return clips[0];
    })();
    setOpsView("post", chosen);
  }

  function openChatForClip(clip) {
    const chosen = clip || { id: GENERAL_CLIP_ID, title: GENERAL_CLIP_TITLE };
    state.refocusChat = true;
    state.chatEditPlaceholder = Boolean(chosen && chosen.id && chosen.id !== GENERAL_CLIP_ID);
    setOpsView("chat", chosen);
  }

  function makeCardAction(className, label, onOpen) {
    const btn = document.createElement("span");
    btn.setAttribute("role", "button");
    btn.tabIndex = 0;
    btn.className = className;
    btn.textContent = label;
    btn.addEventListener("click", onOpen);
    btn.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") onOpen(e);
    });
    return btn;
  }

  function injectPostThisVideo() {
    const view = currentVideoView();
    const show = !state.view && (view === "cutting" || view === "library");
    document.querySelectorAll(".studio-ops-post-this, .studio-ops-chat-this").forEach((el) => {
      if (!show) el.remove();
    });
    if (!show) return;

    document.querySelectorAll(".studio-ops-post-this-view, .studio-ops-chat-this-view").forEach((el) => el.remove());

    const cards = view === "cutting"
      ? document.querySelectorAll(".cutting-layout .cut-card, .cutting-layout .clip-slot")
      : document.querySelectorAll(".library-mosaic .library-card, .library-grid .library-card");
    cards.forEach((card) => {
      if (card.style.visibility === "hidden") return;
      if (!card.querySelector(".studio-ops-chat-this-card")) {
        card.appendChild(makeCardAction("studio-ops-chat-this studio-ops-chat-this-card studio-ops-edit-video", "Edit Video", (e) => {
          e.preventDefault();
          e.stopPropagation();
          openChatForClip(selectedClipFromCard(card));
        }));
      }
      if (card.querySelector(".studio-ops-post-this-card")) return;
      card.appendChild(makeCardAction("studio-ops-post-this studio-ops-post-this-card", "Post This Video", (e) => {
        e.preventDefault();
        e.stopPropagation();
        openPostForClip(selectedClipFromCard(card));
      }));
    });
  }

  function panelHost() {
    const stage = document.querySelector(".stage");
    if (!stage) return null;
    let host = document.getElementById("studio-ops-panel");
    if (!host) {
      host = document.createElement("div");
      host.id = "studio-ops-panel";
      stage.appendChild(host);
    } else if (host.parentElement !== stage) {
      stage.appendChild(host);
    }
    return host;
  }

  function renderPanel() {
    const host = panelHost();
    if (!host) return;
    if (!state.view) {
      host.innerHTML = "";
      host.hidden = true;
      return;
    }
    host.hidden = false;
    if (chatRenderLocked() && host.dataset.view === state.view && host.innerHTML) return;
    const samuelBot = (state.socials.groups.samuel && state.socials.groups.samuel.bot) || "";
    const caseyBot = (state.socials.groups.casey && state.socials.groups.casey.bot) || "";
    const thread = threadForClipId(state.chatClipId);
    const signature = [
      state.view,
      state.notice || "",
      (state.posts && state.posts[0] && state.posts[0].id) || "",
      state.postClipId || "",
      samuelBot,
      caseyBot,
      String((state.socials.groups.samuel.personalBots || []).length),
      String((state.socials.groups.casey.personalBots || []).length),
      state.postWarning || "",
      JSON.stringify(state.testResults || {}),
      JSON.stringify(state.testFailed || {}),
      state.chatClipId || "",
      threadSignature(thread),
      chatClips().map((c) => c.id).join(","),
      state.listening ? "1" : "0",
      state.pendingAttach ? (state.pendingAttach.name + ":" + state.pendingAttach.size + ":" + state.pendingAttach.folder) : "",
      state.attachError || "",
      state.uploadBusy ? "1" : "0",
      clipStatusLabel(selectedChatClip()),
      stableMediaKey(clipPreviewUrl(selectedChatClip())),
      liveProgressModel(thread).header,
      liveStepLabel(liveProgressModel(thread)),
      state.botDetailsOpen ? "1" : "0",
      state.postCaption || "",
      state.postAccountGroup || "",
      state.postAccountChosen ? "1" : "0",
      (state.postPlatforms || []).join(","),
      state.postWhenNow ? "1" : "0",
      state.postDate || "",
      state.postTime || "",
      stableMediaKey(clipPreviewUrl(currentPostClip())),
      liveProgressModel(thread).live ? "1" : "0",
      isAwaitingReply() ? "1" : "0",
      botWorkingActive() ? "1" : "0",
      isAwaitingReply() ? "thinking" : (botWorkingActive() ? "working" : ""),
      String((liveEditJob() && (liveEditJob().id || liveEditJob().status || liveEditJob().status_detail)) || ""),
      String((state.botJobs && state.botJobs[0] && (state.botJobs[0].status || state.botJobs[0].progress)) || ""),
      state.rawVaultFilter || "",
      state.rawVaultQuery || "",
      state.rawVaultError || "",
      String(state.rawVaultLimit || 24),
      (state.clips || []).map((clip) => [clip.id, stableMediaKey(clip.rawUrl), clip.mime, clip.storagePath].join(":")).join(","),
      (state.rawVault || []).map((clip) => [clip.id, stableMediaKey(clip.rawUrl), stableMediaKey(clip.thumbUrl), clip.mime, clip.storagePath, clip.status].join(":")).join(","),
    ].join("|");
    if (host.dataset.view === state.view && host.dataset.sig === signature && host.innerHTML) return;
    const draftEl = host.querySelector("#studio-ops-chat-input");
    if (draftEl) state.chatDraft = draftEl.value;
    const chatInputFocused = Boolean(draftEl && document.activeElement === draftEl);
    const captionEl = host.querySelector("#studio-ops-caption");
    if (captionEl) {
      state.postCaption = captionEl.value;
      state.postCaptionEdited = true;
    }
    const captionFocused = Boolean(captionEl && document.activeElement === captionEl);
    const captionStart = captionFocused ? captionEl.selectionStart : 0;
    const captionEnd = captionFocused ? captionEl.selectionEnd : 0;
    const prevThread = host.querySelector("#studio-ops-thread");
    const prevScroll = prevThread ? prevThread.scrollTop : 0;
    const stickToBottom = Boolean(state.stickChatBottom) || threadNearBottom(prevThread);
    const stage = document.querySelector(".stage");
    const prevStageScroll = stage ? stage.scrollTop : 0;
    host.dataset.view = state.view;
    host.dataset.sig = signature;
    if (state.view === "socials") host.innerHTML = socialsHtml();
    if (state.view === "post") host.innerHTML = postHtml();
    if (state.view === "chat") host.innerHTML = chatHtml();
    if (state.view === "vault") host.innerHTML = rawVaultHtml();
    bindPanel(host);
    if (state.view === "vault") bindVault(host);
    if (state.view === "chat") {
      bindChat(host);
      paintChatVideos(host);
      const threadEl = host.querySelector("#studio-ops-thread");
      if (threadEl) {
        threadEl.scrollTop = stickToBottom ? threadEl.scrollHeight : prevScroll;
        state.stickChatBottom = false;
      }
      const input = host.querySelector("#studio-ops-chat-input");
      if (input) {
        if (state.chatDraft) input.value = state.chatDraft;
        autosizeChatInput(input);
        if (chatInputFocused || state.refocusChat) {
          input.focus();
          state.refocusChat = false;
        }
      }
    } else if (stage) {
      stage.scrollTop = prevStageScroll;
    }
    if (state.view === "post" && captionFocused) {
      const nextCaption = host.querySelector("#studio-ops-caption");
      if (nextCaption) {
        nextCaption.focus();
        try { nextCaption.setSelectionRange(captionStart, captionEnd); } catch { /* ignore */ }
      }
    }
  }

  function botStatusBadgeHtml(groupId, connected) {
    const fail = state.testFailed && state.testFailed[groupId];
    if (fail) {
      const text = /401|403|auth/i.test(String(fail)) ? "Auth failed" : "Check webhook";
      return `<label class="studio-ops-status is-fail"><i></i>${text}</label>`;
    }
    if (!connected) return "";
    return `<label class="studio-ops-status is-on"><i></i>Connected</label>`;
  }

  function closeSchedulePanel() {
    if (!state.postScheduleOpen) return;
    state.postScheduleOpen = false;
    const host = document.getElementById("studio-ops-panel");
    if (host) host.dataset.sig = "";
    renderPanel();
  }

  function monitorPreviewOpen() {
    if (document.querySelector(".app-root.monitor-on")) return true;
    return [...document.querySelectorAll("button")].some((btn) => (btn.textContent || "").trim() === "Exit Monitor Preview");
  }

  function exitMonitorPreview() {
    const btn = [...document.querySelectorAll("button")].find((el) => (el.textContent || "").trim() === "Exit Monitor Preview");
    if (btn) btn.click();
  }

  function tidyStudioChrome() {
    document.querySelectorAll("small, .sample-tag, .counter").forEach((el) => {
      const text = el.textContent || "";
      const next = text.replace(/\b1 studio clips\b/g, "1 studio clip");
      if (next !== text) el.textContent = next;
    });

    const mosaic = document.querySelector(".library-mosaic");
    if (mosaic) {
      const seen = new Set();
      mosaic.querySelectorAll(".library-grid .library-card").forEach((card) => {
        const title = ((card.querySelector("strong") && card.querySelector("strong").textContent) || "").trim().toLowerCase();
        const duplicate = !title || seen.has(title) || card.style.visibility === "hidden";
        if (duplicate) {
          card.hidden = true;
          card.style.display = "none";
          return;
        }
        seen.add(title);
        card.hidden = false;
        card.style.visibility = "visible";
        card.style.display = "";
      });
    }

    const folderEmpty = Boolean(document.querySelector(".ingest-layout"))
      && document.querySelectorAll(".ingest-layout .clip-row").length === 0;
    document.querySelectorAll("label.meta").forEach((label) => {
      if (!/Move to folder/i.test(label.textContent || "")) return;
      label.hidden = folderEmpty;
      label.style.display = folderEmpty ? "none" : "";
    });

    injectViewHelper(".library-mosaic", "Finished videos. Open one in Video Edit Chat or Post & Schedule.");
    injectViewHelper(".cutting-layout .panel", "Clips being cut. Steer the edit in Video Edit Chat.");
    injectViewHelper(".ingest-layout .panel", "Drop a raw video or raw audio file here. Every upload stays in Raw Vault.");
    injectViewHelper(".winners-stage .panel, .winners-layout .panel", "Top clips. Double down on a winner from here.");
  }

  function injectViewHelper(selector, text) {
    if (state.view) return;
    const host = document.querySelector(selector);
    if (!host || host.querySelector(".studio-ops-helper")) return;
    const helper = document.createElement("p");
    helper.className = "studio-ops-helper";
    helper.textContent = text;
    const heading = host.querySelector("h2, h3");
    if (heading) heading.insertAdjacentElement("afterend", helper);
    else host.insertBefore(helper, host.firstChild);
  }

  function personalBotControl(g, data) {
    const bots = Array.isArray(data.personalBots) ? data.personalBots : [];
    const emptyLabel = bots.length ? "Select a personal bot" : "No personal bots added yet";
    const options = bots.map((b) => `<option value="${escapeAttr(b.name)}" ${data.bot === b.name ? "selected" : ""}>${escapeHtml(b.name)}</option>`).join("");
    return `<div class="studio-ops-personal-bot" data-personal-group="${g.id}">
      <div class="studio-ops-bot-row">
        <p class="meta">Personal bot</p>
        <select data-bot-group="${g.id}">
          <option value="">${emptyLabel}</option>
          ${options}
        </select>
      </div>
      <div class="studio-ops-add-bot">
        <input data-personal-name="${g.id}" placeholder="Bot Name" value="">
        <input data-personal-id="${g.id}" placeholder="Bot ID (optional)" value="">
        <input data-personal-webhook="${g.id}" placeholder="Webhook URL (optional)" value="${escapeAttr(data.webhookUrl || "")}">
        <button type="button" class="amber-btn" data-add-bot="${g.id}">Add bot</button>
        <button type="button" class="ghost" data-test-bot="${g.id}">Test Connection</button>
      </div>
      <p class="meta studio-ops-personal-hint">Add the bot that posts for ${escapeHtml(g.label)}.</p>
      ${botStatusBadgeHtml(g.id, Boolean(data.bot || data.webhookUrl))
        ? `<div class="studio-ops-test-row">${botStatusBadgeHtml(g.id, Boolean(data.bot || data.webhookUrl))}</div>`
        : ""}
      <p class="meta" data-test-result="${g.id}">${escapeHtml((state.testResults && state.testResults[g.id]) || "")}</p>
    </div>`;
  }

  function socialsHtml() {
    const groups = GROUPS.map((g) => {
      const data = state.socials.groups[g.id] || defaultSocials().groups[g.id];
      const platforms = PLATFORMS.map((p) => {
        const row = (data.platforms && data.platforms[p.id]) || { handle: "", url: "", connected: false };
        const connectedBadge = row.connected
          ? `<label class="studio-ops-status is-on"><i></i>
            <input type="checkbox" data-group="${g.id}" data-platform="${p.id}" data-field="connected" checked>
            Connected
          </label>`
          : `<input type="checkbox" class="studio-ops-status-input" data-group="${g.id}" data-platform="${p.id}" data-field="connected">`;
        return `<div class="studio-ops-platform">
          <span class="plat-name">${p.label}</span>
          <input data-group="${g.id}" data-platform="${p.id}" data-field="handle" placeholder="@handle" value="${escapeAttr(row.handle || "")}">
          <input data-group="${g.id}" data-platform="${p.id}" data-field="url" placeholder="https://" value="${escapeAttr(row.url || "")}">
          ${connectedBadge}
        </div>`;
      }).join("");
      const botConnected = g.lockedBot
        ? true
        : Boolean(data.bot || data.webhookUrl);
      const botControl = g.lockedBot
        ? `<div class="studio-ops-bot-row"><p class="meta">Bot connection</p><strong>${g.lockedBot}</strong></div>
           <div class="studio-ops-test-row">
             ${botStatusBadgeHtml(g.id, botConnected)}
             <button type="button" class="ghost" data-test-bot="${g.id}">Test Connection</button>
           </div>
           <p class="meta" data-test-result="${g.id}">${escapeHtml((state.testResults && state.testResults[g.id]) || "")}</p>`
        : personalBotControl(g, data);
      return `<div class="studio-ops-group">
        <h3>${g.label}</h3>
        ${platforms}
        ${botControl}
      </div>`;
    }).join("");
    return `<div class="panel hero-copy">
        <h2>Socials &amp; Bots</h2>
        <p class="studio-ops-helper">Save handles here. BCI and Joe post through Social Media Manager; Samuel and Casey add their own bots.</p>
      </div>
      <div class="studio-ops-grid">${groups}</div>
      <div class="panel">
        <div class="studio-ops-savebar">
          <button type="button" class="amber-btn" id="studio-ops-save-socials">Save socials &amp; bots</button>
          <span class="meta" id="studio-ops-socials-note">${escapeHtml(state.notice || "Save syncs Joe, Samuel, and Casey.")}</span>
        </div>
      </div>`;
  }

  function groupIsConnected(groupId) {
    const group = state.socials?.groups?.[groupId] || {};
    return PLATFORMS.some((p) => {
      const row = (group.platforms && group.platforms[p.id]) || {};
      return Boolean(row.connected) || Boolean(String(row.handle || "").trim()) || Boolean(String(row.url || "").trim());
    });
  }
  function connectedPlatformIds(groupId) {
    const group = state.socials?.groups?.[groupId] || {};
    return PLATFORMS.filter((p) => {
      const row = (group.platforms && group.platforms[p.id]) || {};
      return Boolean(row.connected) || Boolean(String(row.handle || "").trim()) || Boolean(String(row.url || "").trim());
    }).map((p) => p.id);
  }
  function ensurePostAccounts() {
    if (!state.postAccountChosen || !GROUPS.some((g) => g.id === state.postAccountGroup)) {
      state.postPlatforms = Array.isArray(state.postPlatforms) ? state.postPlatforms : [];
      return state.postPlatforms;
    }
    const connected = connectedPlatformIds(state.postAccountGroup);
    if (!Array.isArray(state.postPlatforms)) {
      state.postPlatforms = connected.slice();
    } else {
      state.postPlatforms = state.postPlatforms.filter((id) => PLATFORMS.some((p) => p.id === id));
    }
    return state.postPlatforms;
  }
  function postPreviewHtml(clip) {
    if (!clip || clip.id === TEXT_POST_ID) return "";
    const thumb = playableMediaUrl(clip.thumbUrl || "");
    const video = playableMediaUrl(videoUrlForClip(clip));
    if (thumb) {
      return `<img class="studio-ops-post-thumb" src="${escapeAttr(thumb)}" alt="${escapeAttr(clip.title || "Video preview")}">`;
    }
    if (video) {
      return `<video class="studio-ops-post-thumb" src="${escapeAttr(video)}" muted playsinline preload="metadata"></video>`;
    }
    return `<div class="studio-ops-post-thumb is-empty">Preview unavailable</div>`;
  }
  function postHtml() {
    ensurePostClip();
    ensurePostAccounts();
    const unposted = unpostedPostClips();
    const posts = (state.posts || []).slice(0, 8).map((p) => `<div class="studio-ops-post">
        <strong>${escapeHtml(p.clipTitle || p.accountLabel || "Post")}</strong>
        <div class="meta">${escapeHtml(postStatusText(p))}${p.scheduledFor || p.scheduledAt ? " · " + new Date(p.scheduledFor || p.scheduledAt).toLocaleString() : ""}</div>
        ${canRetryPost(p) ? `<button type="button" class="ghost" data-retry-post="${escapeAttr(p.id)}">Retry</button>` : ""}
      </div>`).join("") || `<p class="studio-ops-empty">No posts yet.</p>`;
    const warning = state.postWarning
      ? `<div class="studio-ops-warning" id="studio-ops-post-warning">${escapeHtml(state.postWarning)} <button type="button" class="ghost" id="studio-ops-open-socials">Open Socials &amp; Bots</button></div>`
      : "";
    const accountCards = GROUPS.map((g) => {
      const on = state.postAccountChosen && state.postAccountGroup === g.id;
      return `<button type="button" class="studio-ops-account-card${on ? " is-on" : ""}" data-post-group="${g.id}">
        <strong>${escapeHtml(postAccountLabel(g.id))}</strong>
      </button>`;
    }).join("");
    const videoCards = unposted.map((clip) => {
      const on = state.postClipId === clip.id;
      const thumb = playableMediaUrl(clip.thumbUrl || "");
      const video = playableMediaUrl(videoUrlForClip(clip));
      const media = thumb
        ? `<img src="${escapeAttr(thumb)}" alt="">`
        : (video ? `<video src="${escapeAttr(video)}" muted playsinline preload="metadata"></video>` : `<span>No preview</span>`);
      const previewUrl = video || thumb;
      const mime = clip.mime || (thumb && !video ? "image/jpeg" : "video/mp4");
      const downloadUrl = playableMediaUrl(downloadUrlForClip(clip, previewUrl)) || previewUrl;
      const watchBtn = previewUrl
        ? `<button type="button" class="ghost studio-ops-watch studio-ops-video-pick-watch" data-post-watch data-phone-open aria-label="Watch ${escapeAttr(clip.title || "video")}"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.1 1.7v8.6L10.2 6z" fill="currentColor"/></svg>Watch</button>`
        : "";
      const editBtn = `<button type="button" class="amber-btn studio-ops-edit-video studio-ops-video-pick-edit" data-edit-video="${escapeAttr(clip.workspaceId || clip.id || "")}">Edit Video</button>`;
      return `<div class="studio-ops-video-pick${on ? " is-on" : ""}" role="button" tabindex="0" data-post-clip="${escapeAttr(clip.id)}" data-phone-preview="${escapeAttr(previewUrl)}" data-phone-download="${escapeAttr(downloadUrl)}" data-phone-title="${escapeAttr(clip.title || "Video")}" data-phone-mime="${escapeAttr(mime)}" data-phone-clip="${escapeAttr(clip.workspaceId || clip.id || "")}">
        <span class="studio-ops-video-pick-media">${media}</span>
        <strong>${escapeHtml(clip.title)}</strong>
        <span class="studio-ops-video-pick-actions">${watchBtn}${editBtn}</span>
      </div>`;
    }).join("") || `<p class="studio-ops-empty">${collectClips({ allowEmpty: true }).some((clip) => clip && clip.id !== TEXT_POST_ID) ? "Every finished video is already posted or scheduled." : "No finished videos yet. Drop a raw clip in Video Edit Chat first."}</p>`;
    const group = state.socials?.groups?.[state.postAccountGroup] || {};
    const platformBoxes = PLATFORMS.map((p) => {
      const row = (group.platforms && group.platforms[p.id]) || {};
      const connected = Boolean(row.connected) || Boolean(String(row.handle || "").trim()) || Boolean(String(row.url || "").trim());
      const on = (state.postPlatforms || []).includes(p.id);
      return `<button type="button" class="studio-ops-platform-box${on ? " is-on" : ""}${connected ? "" : " is-off"}" data-post-platform="${p.id}" ${connected ? "" : "disabled"}>
        <strong>${escapeHtml(p.label)}</strong>
        <span>${connected ? (on ? "Selected" : "Tap to select") : "Not connected"}</span>
      </button>`;
    }).join("");
    const showRest = state.postAccountChosen;
    const showSocials = showRest && Boolean(state.postClipId);
    return `<div class="panel studio-ops-post-view">
        <h2>Post &amp; Schedule</h2>
        <p class="studio-ops-helper">Pick account, video, socials, then time. Nothing posts until you tap Submit.</p>
        ${warning}
        <section class="studio-ops-step">
          <h3>1. Account</h3>
          <div class="studio-ops-account-grid" id="studio-ops-account-pills">${accountCards}</div>
        </section>
        ${showRest ? `<section class="studio-ops-step">
          <h3>2. Video</h3>
          <div class="studio-ops-video-grid" id="studio-ops-video-picks">${videoCards}</div>
        </section>` : ""}
        ${showRest && state.postClipId ? `<section class="studio-ops-step studio-ops-caption-box">
          <div class="studio-ops-caption-head">
            <h3>Caption / Description</h3>
            ${state.postClipId !== TEXT_POST_ID ? `<button type="button" class="amber-btn studio-ops-edit-video" data-edit-video="${escapeAttr(clipRecordId(currentPostClip()) || state.postClipId)}">Edit Video</button>` : ""}
          </div>
          <label class="meta studio-ops-caption-edit">Caption
            <textarea id="studio-ops-caption">${escapeHtml(ensurePostCaption())}</textarea>
          </label>
          <div class="studio-ops-caption-actions">
            <button type="button" class="amber-btn" id="studio-ops-save-caption">Save</button>
            <span class="meta" id="studio-ops-caption-note">${escapeHtml(state.clipCaptionNote || "Edit the caption, then Save. Submit uses this text.")}</span>
          </div>
        </section>` : ""}
        ${showSocials ? `<section class="studio-ops-step">
          <h3>3. Socials</h3>
          <div class="studio-ops-platform-grid" id="studio-ops-platform-picks">${platformBoxes}</div>
        </section>
        <section class="studio-ops-step">
          <h3>4. Time &amp; Submit</h3>
          <div class="studio-ops-when-toggle">
            <button type="button" class="studio-ops-pill${state.postWhenNow ? " is-on" : ""}" id="studio-ops-when-now">Now</button>
            <button type="button" class="studio-ops-pill${state.postWhenNow ? "" : " is-on"}" id="studio-ops-when-later">Schedule</button>
          </div>
          <div class="form-grid studio-ops-schedule-fields" ${state.postWhenNow ? "hidden" : ""}>
            <label class="meta">Date
              <input type="date" id="studio-ops-date" value="${escapeAttr(state.postDate || "")}">
            </label>
            <label class="meta">Time
              <input type="time" id="studio-ops-time" value="${escapeAttr(state.postTime || "")}">
            </label>
          </div>
          <button type="button" class="amber-btn studio-ops-submit" id="studio-ops-submit">Submit</button>
          <p class="meta" id="studio-ops-post-note">${escapeHtml(state.notice || "Review the caption, then Submit.")}</p>
        </section>` : ""}
        <details class="studio-ops-post-log">
          <summary>Posted &amp; scheduled</summary>
          <div class="studio-ops-post-list">${posts}</div>
        </details>
      </div>`;
  }

  function bindPanel(host) {
    const saveBtn = host.querySelector("#studio-ops-save-socials");
    if (saveBtn) saveBtn.addEventListener("click", () => void saveSocials(host));
    host.querySelectorAll("[data-test-bot]").forEach((btn) => {
      btn.addEventListener("click", () => void testBotConnection(host, btn.getAttribute("data-test-bot")));
    });
    host.querySelectorAll("[data-retry-post]").forEach((btn) => {
      btn.addEventListener("click", () => void retryPost(host, btn.getAttribute("data-retry-post")));
    });
    bindPhonePreview(host);
    const openSocials = host.querySelector("#studio-ops-open-socials");
    if (openSocials) openSocials.addEventListener("click", () => setOpsView("socials"));
    host.querySelectorAll("[data-add-bot]").forEach((btn) => {
      btn.addEventListener("click", () => void addPersonalBot(host, btn.getAttribute("data-add-bot")));
    });
    host.querySelectorAll("[data-bot-group]").forEach((sel) => {
      sel.addEventListener("change", () => {
        const groupId = sel.getAttribute("data-bot-group");
        applyPersonalBotSelection(groupId, sel.value);
        saveJson(LS_SOCIALS, state.socials);
      });
    });
    host.querySelectorAll("[data-post-group]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.postAccountGroup = btn.getAttribute("data-post-group") || "";
        state.postAccountChosen = Boolean(state.postAccountGroup);
        state.postPlatforms = connectedPlatformIds(state.postAccountGroup);
        host.dataset.sig = "";
        renderPanel();
      });
    });
    host.querySelectorAll("[data-post-clip]").forEach((card) => {
      const selectClip = () => {
        const clipId = card.getAttribute("data-post-clip") || "";
        const clip = unpostedPostClips().find((item) => item.id === clipId) || clipByAnyId(clipId);
        state.postClipId = clipId;
        state.postClipTitle = (clip && clip.title) || clipId;
        state.clipCaptionNote = "";
        state.postCaption = clipCaptionValue(clip || currentPostClip());
        state.postCaptionEdited = true;
        host.dataset.sig = "";
        renderPanel();
      };
      card.addEventListener("click", (e) => {
        if (e.target.closest("[data-post-watch], [data-phone-open], [data-edit-video]")) return;
        selectClip();
      });
      card.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        if (e.target.closest("[data-post-watch], [data-phone-open], [data-edit-video]")) return;
        e.preventDefault();
        selectClip();
      });
    });
    host.querySelectorAll("[data-post-watch]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        openPhonePreview(btn.closest("[data-phone-preview]"));
      });
    });
    host.querySelectorAll("[data-edit-video]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const clip = clipByAnyId(btn.getAttribute("data-edit-video") || "") || currentPostClip();
        openChatForClip(clip);
      });
    });
    host.querySelectorAll("[data-post-platform]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-post-platform");
        if (!id || btn.disabled) return;
        const next = new Set(state.postPlatforms || []);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        state.postPlatforms = [...next];
        host.dataset.sig = "";
        renderPanel();
      });
    });
    const captionEl = host.querySelector("#studio-ops-caption");
    if (captionEl) {
      captionEl.addEventListener("input", () => {
        state.postCaption = captionEl.value;
        state.postCaptionEdited = true;
        rememberClipCaption(clipRecordId(currentPostClip()) || state.postClipId, captionEl.value, true);
      });
      captionEl.addEventListener("blur", () => {
        const clipId = clipRecordId(currentPostClip()) || state.postClipId;
        if (!clipId || clipId === TEXT_POST_ID) return;
        void saveClipCaption(clipId, captionEl.value).then(() => {
          const note = host.querySelector("#studio-ops-caption-note");
          if (note) note.textContent = "Caption saved.";
        }).catch((err) => {
          const note = host.querySelector("#studio-ops-caption-note");
          if (note) note.textContent = (err && err.message) || "Could not save caption.";
        });
      });
    }
    const saveCaption = host.querySelector("#studio-ops-save-caption");
    if (saveCaption) saveCaption.addEventListener("click", () => {
      const field = host.querySelector("#studio-ops-caption");
      const clipId = clipRecordId(currentPostClip()) || state.postClipId;
      if (field) {
        state.postCaption = field.value;
        state.postCaptionEdited = true;
      }
      if (!clipId || clipId === TEXT_POST_ID) return;
      void saveClipCaption(clipId, (field && field.value) || state.postCaption).then(() => {
        const note = host.querySelector("#studio-ops-caption-note");
        if (note) note.textContent = "Caption saved.";
      }).catch((err) => {
        const note = host.querySelector("#studio-ops-caption-note");
        if (note) note.textContent = (err && err.message) || "Could not save caption.";
      });
    });
    const whenNow = host.querySelector("#studio-ops-when-now");
    if (whenNow) whenNow.addEventListener("click", () => {
      state.postWhenNow = true;
      host.dataset.sig = "";
      renderPanel();
    });
    const whenLater = host.querySelector("#studio-ops-when-later");
    if (whenLater) whenLater.addEventListener("click", () => {
      state.postWhenNow = false;
      if (!state.postDate || !state.postTime) {
        const later = new Date(Date.now() + 60 * 60 * 1000);
        state.postDate = later.toISOString().slice(0, 10);
        state.postTime = String(later.getHours()).padStart(2, "0") + ":" + String(later.getMinutes()).padStart(2, "0");
      }
      host.dataset.sig = "";
      renderPanel();
    });
    const submit = host.querySelector("#studio-ops-submit");
    if (submit) submit.addEventListener("click", () => {
      const dateEl = host.querySelector("#studio-ops-date");
      const timeEl = host.querySelector("#studio-ops-time");
      if (dateEl) state.postDate = dateEl.value;
      if (timeEl) state.postTime = timeEl.value;
      void submitPost(host, state.postWhenNow ? "post_now" : "schedule");
    });
    const dateEl = host.querySelector("#studio-ops-date");
    const timeEl = host.querySelector("#studio-ops-time");
    if (dateEl) dateEl.addEventListener("change", () => { state.postDate = dateEl.value; });
    if (timeEl) timeEl.addEventListener("change", () => { state.postTime = timeEl.value; });
  }

  function applyPersonalBotSelection(groupId, botName) {
    const group = state.socials.groups[groupId];
    if (!group || group.botLocked) return;
    const name = String(botName || "").trim();
    group.bot = name;
    const selected = (group.personalBots || []).find((b) => b.name === name);
    group.botId = selected ? selected.botId : "";
    group.webhookUrl = selected ? selected.webhookUrl : "";
  }

  function readSocialsFromDom(host) {
    const next = normalizeSocials(state.socials);
    host.querySelectorAll("[data-group][data-platform][data-field]").forEach((el) => {
      const group = next.groups[el.getAttribute("data-group")];
      const plat = group && group.platforms[el.getAttribute("data-platform")];
      if (!plat) return;
      const field = el.getAttribute("data-field");
      if (field === "connected") plat.connected = Boolean(el.checked);
      else plat[field] = el.value.trim();
    });
    for (const g of GROUPS) {
      const group = next.groups[g.id];
      for (const p of PLATFORMS) {
        const plat = group.platforms[p.id];
        plat.connected = Boolean(plat.connected) || Boolean(plat.handle) || Boolean(plat.url);
      }
    }
    host.querySelectorAll("[data-bot-group]").forEach((el) => {
      const group = next.groups[el.getAttribute("data-bot-group")];
      if (!group || group.botLocked) return;
      group.bot = el.value.trim();
      const selected = (group.personalBots || []).find((b) => b.name === group.bot);
      group.botId = selected ? selected.botId : group.botId || "";
      group.webhookUrl = selected ? selected.webhookUrl : group.webhookUrl || "";
    });
    host.querySelectorAll("[data-personal-webhook]").forEach((el) => {
      const group = next.groups[el.getAttribute("data-personal-webhook")];
      if (!group || group.botLocked) return;
      const webhookUrl = el.value.trim().slice(0, 400);
      if (!webhookUrl) return;
      group.webhookUrl = webhookUrl;
      const selected = (group.personalBots || []).find((b) => b.name === group.bot);
      if (selected) selected.webhookUrl = webhookUrl;
    });
    next.groups.bci.bot = "Social Media Manager";
    next.groups.joe.bot = "Social Media Manager";
    return next;
  }

  async function persistSocials() {
    saveJson(LS_SOCIALS, state.socials);
    try {
      const data = await api("/api/studio/socials", { method: "POST", body: JSON.stringify({ socials: state.socials }) });
      if (data.socials) { state.socials = normalizeSocials(data.socials); saveJson(LS_SOCIALS, state.socials); }
      if (data.botBridge) state.botBridge = data.botBridge;
      return data.persisted ? "Saved to the studio." : "Saved on this device. Studio sync will retry.";
    } catch {
      return "Saved on this device.";
    }
  }

  async function saveSocials(host) {
    state.socials = readSocialsFromDom(host);
    state.notice = await persistSocials();
    host.dataset.sig = "";
    renderPanel();
  }

  async function addPersonalBot(host, groupId) {
    state.socials = readSocialsFromDom(host);
    const group = state.socials.groups[groupId];
    if (!group || group.botLocked) return;
    const nameEl = host.querySelector(`[data-personal-name="${groupId}"]`);
    const idEl = host.querySelector(`[data-personal-id="${groupId}"]`);
    const hookEl = host.querySelector(`[data-personal-webhook="${groupId}"]`);
    const name = ((nameEl && nameEl.value) || "").trim().slice(0, 80);
    const botId = ((idEl && idEl.value) || "").trim().slice(0, 120);
    const webhookUrl = ((hookEl && hookEl.value) || "").trim().slice(0, 400);
    if (!name) {
      state.notice = "Type a bot name to add a personal bot.";
      host.dataset.sig = "";
      renderPanel();
      return;
    }
    group.personalBots = sanitizePersonalBots(group.personalBots);
    const existing = group.personalBots.find((b) => b.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      if (botId) existing.botId = botId;
      if (webhookUrl) existing.webhookUrl = webhookUrl;
      group.bot = existing.name;
      group.botId = existing.botId;
      group.webhookUrl = existing.webhookUrl;
    } else {
      const bot = { name, botId, webhookUrl };
      group.personalBots.push(bot);
      group.bot = name;
      group.botId = botId;
      group.webhookUrl = webhookUrl;
    }
    state.notice = (await persistSocials()).replace("Saved", "Added " + group.bot + " and saved");
    host.dataset.sig = "";
    renderPanel();
  }

  async function submitPost(host, action) {
    if (!state.postAccountChosen || !state.postAccountGroup) {
      state.notice = "Pick who is posting first.";
      host.dataset.sig = "";
      renderPanel();
      return;
    }
    if (!state.postClipId) {
      state.notice = "Pick an unposted video first.";
      host.dataset.sig = "";
      renderPanel();
      return;
    }
    const accountGroup = state.postAccountGroup;
    const clipId = state.postClipId;
    const clipTitle = state.postClipTitle || "Studio video";
    const platforms = (state.postPlatforms || []).slice();
    const captionEl = host.querySelector("#studio-ops-caption");
    const caption = sanitizeStudioCaption((captionEl && captionEl.value) || state.postCaption || ensurePostCaption());
    const hashtags = "";
    const link = (host.querySelector("#studio-ops-link") && host.querySelector("#studio-ops-link").value.trim()) || "";
    const date = (host.querySelector("#studio-ops-date") && host.querySelector("#studio-ops-date").value) || state.postDate || "";
    const time = (host.querySelector("#studio-ops-time") && host.querySelector("#studio-ops-time").value) || state.postTime || "";
    if (!platforms.length) { state.notice = "Select at least one platform."; renderPanel(); return; }
    const missing = missingTargetsFor(accountGroup, platforms);
    if (missing.length) {
      state.postWarning = "Add a handle or URL in Socials & Bots for: " + missing.map(platformLabel).join(", ") + ".";
      state.notice = state.postWarning;
      host.dataset.sig = "";
      renderPanel();
      return;
    }
    state.postWarning = "";
    let scheduledFor = null;
    if (action === "schedule") {
      if (!date || !time) { state.notice = "Pick a schedule date and time."; renderPanel(); return; }
      scheduledFor = new Date(date + "T" + time).toISOString();
    }
    const clipMeta = collectClips().find((c) => c.id === clipId) || {};
    const group = state.socials.groups[accountGroup] || {};
    const targets = platforms.map((platform) => {
      const row = (group.platforms && group.platforms[platform]) || {};
      return { platform, handle: row.handle || "", url: row.url || "", connected: Boolean(row.connected) };
    });
    const localPost = {
      id: "local-" + Date.now(),
      status: action === "schedule" ? "scheduled" : "queued",
      statusLabel: action === "schedule" ? "Scheduled" : "Queued",
      action,
      mode: action === "schedule" ? "schedule" : "now",
      accountGroup,
      accountLabel: (GROUPS.find((g) => g.id === accountGroup) || {}).label,
      platforms,
      targets,
      caption: link ? (caption ? caption + " " + link : link) : caption,
      hashtags,
      clipId,
      clipTitle,
      clipUrl: clipMeta.url || link || "",
      botName: assignedBot(accountGroup),
      assignedBot: assignedBot(accountGroup),
      requested_by: founderName(),
      requestedBy: founderName(),
      scheduledFor,
      scheduledAt: scheduledFor,
      needsWebhook: (accountGroup === "samuel" || accountGroup === "casey") && !String(group.webhookUrl || "").trim(),
      hint: (accountGroup === "samuel" || accountGroup === "casey") && !String(group.webhookUrl || "").trim()
        ? "Add webhook URL in Socials & Bots for live auto-dispatch"
        : "",
      createdAt: new Date().toISOString(),
    };
    if (localPost.needsWebhook) localPost.statusLabel = "Queued (no webhook yet)";
    state.posts = [localPost, ...(state.posts || [])];
    saveJson(LS_POSTS, state.posts);
    state.notice = localPost.statusLabel + ". Nothing posted automatically.";
    try {
      const data = await api("/api/studio/posts", {
        method: "POST",
        body: JSON.stringify({
          action,
          accountGroup,
          platforms,
          caption: localPost.caption,
          hashtags,
          clipId,
          clipTitle,
          clipUrl: localPost.clipUrl,
          scheduledFor,
          scheduledAt: scheduledFor,
        }),
      });
      if (Array.isArray(data.posts)) { state.posts = data.posts; saveJson(LS_POSTS, state.posts); }
      if (data.post && data.post.statusLabel) state.notice = data.post.statusLabel;
    } catch (err) {
      const message = err && err.message ? err.message : "";
      if (/Socials & Bots|handle or URL/i.test(message)) {
        state.postWarning = message;
        state.notice = message;
        state.posts = (state.posts || []).filter((p) => p.id !== localPost.id);
        saveJson(LS_POSTS, state.posts);
      }
    }
    state.postScheduleOpen = false;
    host.dataset.sig = "";
    renderPanel();
  }

  async function testBotConnection(host, groupId) {
    state.socials = readSocialsFromDom(host);
    saveJson(LS_SOCIALS, state.socials);
    const webhookEl = host.querySelector(`[data-personal-webhook="${groupId}"]`);
    const webhookUrl = ((webhookEl && webhookEl.value) || state.socials.groups[groupId]?.webhookUrl || "").trim();
    state.testResults = state.testResults || {};
    state.testResults[groupId] = "Testing connection…";
    const resultEl = host.querySelector(`[data-test-result="${groupId}"]`);
    if (resultEl) resultEl.textContent = state.testResults[groupId];
    try {
      const data = await api("/api/studio/bot-test", {
        method: "POST",
        body: JSON.stringify({ accountGroup: groupId, webhookUrl }),
      });
      if (data.botBridge) state.botBridge = data.botBridge;
      state.testResults[groupId] = data.statusLabel || (data.ok ? "Connected" : "Dispatch failed");
      state.testFailed = state.testFailed || {};
      if (data.ok) delete state.testFailed[groupId];
      else state.testFailed[groupId] = state.testResults[groupId];
    } catch (err) {
      state.testResults[groupId] = "Dispatch failed: " + ((err && err.message) || "Could not reach the studio");
      state.testFailed = state.testFailed || {};
      state.testFailed[groupId] = state.testResults[groupId];
    }
    host.dataset.sig = "";
    renderPanel();
  }

  async function retryPost(host, postId) {
    state.notice = "Retrying dispatch…";
    try {
      const data = await api("/api/studio/posts", {
        method: "POST",
        body: JSON.stringify({ action: "retry", postId }),
      });
      if (Array.isArray(data.posts)) { state.posts = data.posts; saveJson(LS_POSTS, state.posts); }
      state.notice = (data.post && data.post.statusLabel) || "Retry finished.";
    } catch (err) {
      const message = (err && err.message) || "Retry failed";
      if (/Socials & Bots|handle or URL/i.test(message)) state.postWarning = message;
      state.notice = "Dispatch failed: " + message;
    }
    host.dataset.sig = "";
    renderPanel();
  }

  function chatHost() {
    const stage = document.querySelector(".stage");
    if (!stage) return null;
    let host = document.getElementById("studio-ops-chat");
    if (!host) {
      host = document.createElement("div");
      host.id = "studio-ops-chat";
      stage.appendChild(host);
    } else if (host.parentElement !== stage) {
      stage.appendChild(host);
    }
    return host;
  }

  function renderChat() {
    const host = chatHost();
    if (!host) return;
    host.innerHTML = "";
    host.hidden = true;
    if (state.view === "chat") {
      const panel = document.getElementById("studio-ops-panel");
      if (panel) panel.dataset.sig = "";
      renderPanel();
    }
  }

  function clipBarHtml() {
    const clip = selectedChatClip();
    if (!clip || clip.id === GENERAL_CLIP_ID) return "";
    const status = clipStatusLabel(clip) || "Raw";
    return `<div class="studio-ops-clip-bar">
      <div class="studio-ops-clip-meta">
        <strong>${escapeHtml(clip.title)}</strong>
        <span class="studio-ops-clip-status">${escapeHtml(status)}</span>
        ${clip.folder ? `<span class="meta">${escapeHtml(clip.folder)}</span>` : ""}
      </div>
    </div>`;
  }
  function typingHtml() {
    if (!botWorkingActive()) return "";
    return `<div class="studio-ops-bubble bot studio-ops-typing studio-ops-working" id="studio-ops-working" aria-live="polite">
      <span class="studio-ops-working-bot" aria-hidden="true">
        <svg viewBox="0 0 32 32" width="22" height="22">
          <rect x="7" y="10" width="18" height="14" rx="5" fill="#0a3340" stroke="#5eead4" stroke-width="1.6"/>
          <circle cx="13" cy="17" r="1.7" fill="#f0b429"/>
          <circle cx="19" cy="17" r="1.7" fill="#f0b429"/>
          <path d="M16 6.5v3.6" stroke="#5eead4" stroke-width="1.6" stroke-linecap="round"/>
          <circle cx="16" cy="5.4" r="1.5" fill="#f0b429"/>
          <path d="M12.2 21.4h7.6" stroke="#5eead4" stroke-width="1.4" stroke-linecap="round"/>
        </svg>
      </span>
      <span class="studio-ops-typing-dots" aria-hidden="true"><i></i><i></i><i></i></span>
      <span class="studio-ops-working-label">${escapeHtml(workingStatusLabel())}</span>
      <span class="meta">Command Studio</span>
    </div>`;
  }
  function paintWorkingIndicator() {
    const row = document.getElementById("studio-ops-working");
    if (!botWorkingActive()) {
      if (row) row.remove();
      return;
    }
    const label = row && row.querySelector(".studio-ops-working-label");
    if (label) label.textContent = workingStatusLabel();
    const pill = document.querySelector("#studio-ops-live-toggle span");
    if (pill && (state.liveProgressStartedAt || state.uploadBusy || liveEditJob())) {
      const thread = threadForClipId(state.chatClipId);
      const step = liveStepLabel(liveProgressModel(thread)) || "Working";
      pill.textContent = step + " · " + liveElapsedLabel();
    }
  }
  function autosizeChatInput(input) {
    if (!input) return;
    input.style.height = "auto";
    input.style.height = Math.min(140, Math.max(44, input.scrollHeight)) + "px";
  }
  function threadVideoHtml(thread) {
    const clip = selectedChatClip();
    const url = playableMediaUrl(videoUrlForClip(clip));
    if (!url) return "";
    const alreadyInThread = (thread || []).some((msg) => {
      const video = messageVideo(msg);
      return video && (video.clipId === (clip.workspaceId || clip.id) || stableMediaKey(video.url) === stableMediaKey(url));
    });
    if (alreadyInThread) return "";
    return `<div class="studio-ops-bubble bot studio-ops-video-bubble">${videoCardHtml({
      url,
      downloadUrl: playableMediaUrl(downloadUrlForClip(clip, url)) || url,
      title: clip.title,
      mime: clip.mime,
      clipId: clip.workspaceId || clip.id,
    })}<span class="meta">${escapeHtml(clip.title)}</span></div>`;
  }
  function pendingAttachHtml() {
    const pending = state.pendingAttach;
    if (!pending) {
      return `${state.attachError ? `<p class="studio-ops-attach-error" id="studio-ops-attach-error">${escapeHtml(state.attachError)}</p>` : `<p class="studio-ops-attach-error" id="studio-ops-attach-error" hidden></p>`}
        <p class="meta studio-ops-upload-status" id="studio-ops-upload-status">${escapeHtml(state.uploadStatus || "")}</p>`;
    }
    return `<div class="studio-ops-attach-pill" id="studio-ops-attach-pill">
        <div class="studio-ops-attach-copy">
          <strong>${escapeHtml(pending.name)}</strong>
          <span class="meta">${escapeHtml(formatBytes(pending.size))}</span>
        </div>
        <label class="meta studio-ops-attach-folder">Folder
          <select id="studio-ops-attach-folder"${state.uploadBusy ? " disabled" : ""}>
            ${CLIP_FOLDERS.map((folder) => `<option value="${escapeAttr(folder)}" ${folder === pending.folder ? "selected" : ""}>${escapeHtml(folder)}</option>`).join("")}
          </select>
        </label>
        <button type="button" class="ghost studio-ops-attach-remove" id="studio-ops-attach-remove" aria-label="Remove attached video"${state.uploadBusy ? " disabled" : ""}>×</button>
      </div>
      <p class="studio-ops-attach-error" id="studio-ops-attach-error"${state.attachError ? "" : " hidden"}>${escapeHtml(state.attachError || "")}</p>
      <p class="meta studio-ops-upload-status" id="studio-ops-upload-status">${escapeHtml(state.uploadStatus || "")}</p>`;
  }

  function rawVaultCardHtml(clip) {
    const kind = rawVaultKind(clip);
    const url = rawClipUrl(clip);
    const downloadUrl = rawDownloadUrl(clip) || url;
    const when = formatChatTime(clip.createdAt);
    const size = formatBytes(clip.sizeBytes);
    const duration = formatDuration(clip.durationSec);
    const meta = [when, size, duration].filter(Boolean).join(" · ");
    const title = clip.title || clip.filename || "Raw upload";
    if (kind === "audio") {
      return `<article class="studio-ops-vault-card is-audio" data-vault-kind="audio">
        <strong>${escapeHtml(title)}</strong>
        <p class="meta">${escapeHtml(meta)}</p>
        ${url ? `<audio controls preload="metadata" src="${escapeAttr(url)}"></audio>` : `<p class="studio-ops-empty">Audio file is still signing.</p>`}
        <div class="studio-ops-vault-actions">
          <button type="button" class="ghost" data-vault-chat="${escapeAttr(clip.workspaceId || clip.id)}">Open in Edit Chat</button>
          ${downloadUrl ? `<a class="ghost studio-ops-watch" href="${escapeAttr(downloadUrl)}" download="${escapeAttr(clip.filename || title)}">Download</a>` : ""}
        </div>
      </article>`;
    }
    return `<article class="studio-ops-vault-card is-footage" data-vault-kind="footage" data-phone-preview="${escapeAttr(url)}" data-phone-download="${escapeAttr(downloadUrl || url)}" data-phone-title="${escapeAttr(title)}" data-phone-mime="${escapeAttr(clip.mime || "video/mp4")}" data-phone-clip="${escapeAttr(clip.workspaceId || clip.id)}" data-phone-raw="1">
      <div class="studio-ops-vault-thumb" data-phone-open role="button" tabindex="0" aria-label="Watch raw footage">
        ${(() => { const thumb = playableMediaUrl(clip.thumbUrl || ""); return thumb ? `<img src="${escapeAttr(thumb)}" alt="" decoding="async">` : `<span>Raw footage</span>`; })()}
      </div>
      <strong>${escapeHtml(title)}</strong>
      <p class="meta">${escapeHtml(meta)}</p>
      <div class="studio-ops-vault-actions">
        <button type="button" class="amber-btn" data-phone-open>Watch Raw</button>
        <button type="button" class="ghost" data-vault-chat="${escapeAttr(clip.workspaceId || clip.id)}">Open in Edit Chat</button>
        ${downloadUrl ? `<a class="ghost studio-ops-watch" href="${escapeAttr(downloadUrl)}" download="${escapeAttr(clip.filename || title)}">Download</a>` : ""}
      </div>
    </article>`;
  }
  function rawVaultHtml() {
    const clips = rawVaultClips();
    const limit = Math.max(24, Number(state.rawVaultLimit) || 24);
    const visible = clips.slice(0, limit);
    const filter = state.rawVaultFilter || "all";
    const pills = [
      { id: "all", label: "All" },
      { id: "footage", label: "Raw Footage" },
      { id: "audio", label: "Raw Audio" },
    ].map((pill) => `<button type="button" class="studio-ops-pill${filter === pill.id ? " is-on" : ""}" data-vault-filter="${pill.id}"><strong>${pill.label}</strong></button>`).join("");
    const cards = visible.map(rawVaultCardHtml).join("") || `<p class="studio-ops-empty">${filter === "audio" ? "No raw audio yet. Drop an M4A, MP3, or WAV file here." : filter === "footage" ? "No raw footage yet. Drop an MP4 or MOV here." : "No raw footage or audio yet. Drop a file here to keep it in Raw Vault."}</p>`;
    return `<div class="panel studio-ops-vault" id="studio-ops-vault-drop">
      <div class="studio-ops-vault-head">
        <div>
          <strong>Raw Vault</strong>
          <p class="studio-ops-helper">Every uploaded raw video and raw audio file stays here so you can watch or listen anytime.</p>
        </div>
      </div>
      <div class="studio-ops-vault-toolbar">
        <div class="studio-ops-pill-row">${pills}</div>
        <input id="studio-ops-vault-search" type="search" placeholder="Search title or filename" value="${escapeAttr(state.rawVaultQuery || "")}">
      </div>
      <label class="studio-ops-vault-dropzone" id="studio-ops-vault-dropzone">
        <strong>Drop raw footage or raw audio here</strong>
        <span class="meta">MP4, MOV, WebM, M4A, MP3, WAV, AAC, OGG, FLAC. 50 MB max.</span>
        <input id="studio-ops-vault-input" type="file" accept="${FILE_ACCEPT}" hidden>
      </label>
      <p class="studio-ops-attach-error" id="studio-ops-vault-error"${state.rawVaultError ? "" : " hidden"}>${escapeHtml(state.rawVaultError || "")}</p>
      <p class="meta studio-ops-upload-status" id="studio-ops-vault-status">${escapeHtml(state.rawVaultStatus || "")}</p>
      <div class="studio-ops-vault-grid">${cards}</div>
      ${clips.length > visible.length ? `<div class="studio-ops-vault-more"><button type="button" class="ghost" id="studio-ops-vault-more">Load more</button></div>` : ""}
    </div>`;
  }
  function bindVault(host) {
    host.querySelectorAll("[data-vault-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.rawVaultFilter = btn.getAttribute("data-vault-filter") || "all";
        state.rawVaultLimit = 24;
        host.dataset.sig = "";
        renderPanel();
      });
    });
    const moreBtn = host.querySelector("#studio-ops-vault-more");
    if (moreBtn) {
      moreBtn.addEventListener("click", () => {
        state.rawVaultLimit = Math.max(24, Number(state.rawVaultLimit) || 24) + 24;
        host.dataset.sig = "";
        renderPanel();
      });
    }
    host.querySelectorAll(".studio-ops-vault-thumb img").forEach((img) => {
      img.addEventListener("error", () => {
        const span = document.createElement("span");
        span.textContent = "Raw footage";
        img.replaceWith(span);
      });
    });
    const search = host.querySelector("#studio-ops-vault-search");
    if (search) {
      search.addEventListener("input", () => {
        state.rawVaultQuery = search.value;
        state.rawVaultLimit = 24;
        host.dataset.sig = "";
        renderPanel();
        const next = document.querySelector("#studio-ops-vault-search");
        if (next) {
          next.focus();
          const end = next.value.length;
          next.setSelectionRange(end, end);
        }
      });
    }
    const input = host.querySelector("#studio-ops-vault-input");
    const zone = host.querySelector("#studio-ops-vault-dropzone");
    if (zone && input) {
      input.addEventListener("change", () => {
        const file = input.files && input.files[0];
        if (file) void uploadRawVaultFile(file);
        input.value = "";
      });
      bindDropTarget(zone, (file) => { void uploadRawVaultFile(file); });
    }
    host.querySelectorAll("[data-vault-chat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const clip = clipByAnyId(btn.getAttribute("data-vault-chat") || "");
        openChatForClip(clip);
      });
    });
  }
  async function uploadRawVaultFile(file) {
    if (state.uploadBusy) return;
    state.rawVaultError = "";
    state.rawVaultStatus = "Preparing upload…";
    const panel = document.getElementById("studio-ops-panel");
    if (panel) panel.dataset.sig = "";
    renderPanel();
    try {
      const saved = await uploadStudioFile(file, DEFAULT_UPLOAD_FOLDER, (status) => {
        state.rawVaultStatus = status;
        const statusEl = document.getElementById("studio-ops-vault-status");
        if (statusEl) statusEl.textContent = status;
      }, { vaultOnly: true });
      state.rawVaultStatus = "Saved " + ((saved && (saved.filename || saved.title)) || file.name) + " to Raw Vault";
      state.rawVaultError = "";
      if (rawVaultKind(saved) === "audio") state.rawVaultFilter = "audio";
      else if (rawVaultKind(saved) === "footage") state.rawVaultFilter = "footage";
    } catch (err) {
      state.rawVaultError = (err && err.message) || "Could not upload that file.";
      state.rawVaultStatus = "";
    } finally {
      const host = document.getElementById("studio-ops-panel");
      if (host) host.dataset.sig = "";
      renderPanel();
    }
  }

  function chatHtml() {
    const clips = ensureClip();
    const thread = threadForClipId(state.chatClipId);
    const bubbles = thread.length
      ? thread.map(bubbleHtml).join("")
      : `<div class="studio-ops-empty studio-ops-chat-empty">Text me a question, a caption tweak, or drop a raw video or audio file. I'll answer here.</div>`;
    const chips = thread.length ? "" : `<div class="studio-ops-chat-chips">
        ${CHAT_CHIPS.map((chip) => `<button type="button" class="studio-ops-chip" data-chip="${escapeAttr(chip)}">${escapeHtml(chip)}</button>`).join("")}
      </div>`;
    return `<div class="panel studio-ops-chat studio-ops-chat-view" id="studio-ops-chat-drop">
      <div class="studio-ops-drop-overlay" id="studio-ops-drop-overlay" aria-hidden="true">
        <strong>Drop a photo, raw video, or raw audio file</strong>
      </div>
      <div class="studio-ops-chat-column">
        <div class="studio-ops-chat-head">
          <div class="studio-ops-chat-heading">
            <strong>Video Edit Chat</strong>
            <p class="studio-ops-helper">Text Command Studio like a teammate. Follow-ups, caption tweaks, and raw video or audio edits all land here.</p>
          </div>
          ${liveBotProgressHtml(thread)}
        </div>
        <label class="studio-ops-chat-picker">
          <select id="studio-ops-chat-clip">${clips.map((c) => `<option value="${escapeAttr(c.id)}" ${c.id === state.chatClipId || c.workspaceId === state.chatClipId ? "selected" : ""}>${escapeHtml(c.title)}</option>`).join("")}</select>
        </label>
        ${clipBarHtml()}
        <div class="studio-ops-thread" id="studio-ops-thread">${bubbles}${threadVideoHtml(thread)}${typingHtml()}</div>
        ${chips}
        ${pendingAttachHtml()}
        <form class="studio-ops-composer" id="studio-ops-composer">
          <textarea id="studio-ops-chat-input" rows="1" placeholder="${escapeAttr(state.chatEditPlaceholder && state.chatClipId !== GENERAL_CLIP_ID ? CHAT_EDIT_PLACEHOLDER : CHAT_PLACEHOLDER)}"${state.uploadBusy ? " disabled" : ""}></textarea>
          <input id="studio-ops-attach-input" type="file" accept="${FILE_ACCEPT}" hidden>
          <button type="button" class="ghost studio-ops-attach-btn" id="studio-ops-attach"${state.uploadBusy ? " disabled" : ""} aria-label="Attach video">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M16.5 6.5v9.25a4.25 4.25 0 1 1-8.5 0V6a2.75 2.75 0 1 1 5.5 0v9.25a1.25 1.25 0 1 1-2.5 0V7h-1.5v8.25a2.75 2.75 0 1 0 5.5 0V6a4.25 4.25 0 1 0-8.5 0v9.75a5.75 5.75 0 1 0 11.5 0V6.5H16.5z"/></svg>
            <span>Attach</span>
          </button>
          <button type="button" class="ghost${state.listening ? " is-listening" : ""}" id="studio-ops-mic"${state.uploadBusy ? " disabled" : ""}>${state.listening ? "Listening" : "Mic"}</button>
          <button type="submit" class="amber-btn"${state.uploadBusy ? " disabled" : ""}>${state.uploadBusy ? "Uploading" : "Send"}</button>
        </form>
      </div>
    </div>`;
  }

  function bubbleHtml(msg) {
    const role = msg.role === "founder" ? "founder" : "bot";
    const who = role === "founder" ? (msg.founder || founderName()) : (msg.senderName || msg.assignedBot || "Command Studio");
    const when = formatChatTime(msg.createdAt);
    const videos = messageVideos(msg);
    const pending = msg && msg.pending ? " is-pending" : "";
    return `<div class="studio-ops-bubble ${role}${pending}">${escapeHtml(msg.message || "")}${videos.map((video) => videoCardHtml(video)).join("")}<span class="meta">${escapeHtml(who)}${when ? " · " + escapeHtml(when) : ""}</span></div>`;
  }

  function paintChatVideos(host) {
    (host || document).querySelectorAll("video.studio-ops-video-media").forEach((video) => {
      if (video.dataset.paintBound === "1") return;
      video.dataset.paintBound = "1";
      const paint = () => {
        try {
          if (video.readyState >= 1 && video.currentTime < 0.05) video.currentTime = 0.1;
        } catch {}
      };
      video.addEventListener("loadedmetadata", paint);
      video.addEventListener("loadeddata", paint);
      if (video.readyState >= 1) paint();
    });
  }

  function bindChat(host) {
    const clip = host.querySelector("#studio-ops-chat-clip");
    if (clip) clip.addEventListener("change", () => {
      state.chatClipId = clip.value;
      state.chatClipTitle = clip.options[clip.selectedIndex].textContent;
      rememberChatClip();
      host.dataset.sig = "";
      renderPanel();
      void refreshChatHistory();
    });
    const form = host.querySelector("#studio-ops-composer");
    if (form) form.addEventListener("submit", (e) => { e.preventDefault(); void sendEdit(host); });
    const input = host.querySelector("#studio-ops-chat-input");
    if (input) {
      input.addEventListener("input", () => {
        state.chatDraft = input.value;
        autosizeChatInput(input);
      });
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          void sendEdit(host);
        }
      });
    }
    host.querySelectorAll("[data-chip]").forEach((chip) => {
      chip.addEventListener("click", () => {
        const field = host.querySelector("#studio-ops-chat-input");
        if (!field) return;
        field.value = chip.getAttribute("data-chip") || "";
        state.chatDraft = field.value;
        field.focus();
      });
    });
    const mic = host.querySelector("#studio-ops-mic");
    if (mic) mic.addEventListener("click", () => startMic(host));
    const attachBtn = host.querySelector("#studio-ops-attach");
    const attachInput = host.querySelector("#studio-ops-attach-input");
    if (attachBtn && attachInput) {
      attachBtn.addEventListener("click", () => attachInput.click());
      attachInput.addEventListener("change", () => {
        const file = attachInput.files && attachInput.files[0];
        if (file) queuePendingAttach(file);
        attachInput.value = "";
      });
    }
    const liveToggle = host.querySelector("#studio-ops-live-toggle");
    if (liveToggle) liveToggle.addEventListener("click", () => {
      state.botDetailsOpen = !state.botDetailsOpen;
      host.dataset.sig = "";
      renderPanel();
    });
    const folder = host.querySelector("#studio-ops-attach-folder");
    if (folder) folder.addEventListener("change", () => {
      if (state.pendingAttach) state.pendingAttach.folder = folder.value || DEFAULT_UPLOAD_FOLDER;
    });
    const remove = host.querySelector("#studio-ops-attach-remove");
    if (remove) remove.addEventListener("click", () => {
      state.pendingAttach = null;
      state.attachError = "";
      state.uploadStatus = "";
      refreshChatPanel();
    });
    bindChatDrop(host.querySelector("#studio-ops-chat-drop") || host);
  }

  function bindDropTarget(target, onFile) {
    if (!target || target.dataset.dropBound === "1") return;
    target.dataset.dropBound = "1";
    let dragDepth = 0;
    const mark = (ev) => {
      if (!isFileDrag(ev)) return false;
      ev.preventDefault();
      if (ev.dataTransfer) ev.dataTransfer.dropEffect = "copy";
      target.classList.add("is-drop-target");
      return true;
    };
    target.addEventListener("dragenter", (ev) => {
      if (!mark(ev)) return;
      dragDepth += 1;
    });
    target.addEventListener("dragover", (ev) => {
      mark(ev);
    });
    target.addEventListener("dragleave", (ev) => {
      if (!isFileDrag(ev)) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) target.classList.remove("is-drop-target");
    });
    target.addEventListener("drop", (ev) => {
      if (!isFileDrag(ev) && !(ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files.length)) return;
      ev.preventDefault();
      ev.stopPropagation();
      dragDepth = 0;
      target.classList.remove("is-drop-target");
      const file = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
      if (file && typeof onFile === "function") onFile(file);
    });
  }

  function bindChatDrop(target) {
    bindDropTarget(target, (file) => { void queuePendingAttach(file); });
  }

  function bindIngestDropzone() {
    const zone = document.querySelector(".dropzone");
    if (!zone) return;
    const input = zone.querySelector("input[type=file]");
    if (input && input.dataset.acceptBound !== "1") {
      input.dataset.acceptBound = "1";
      input.setAttribute("accept", FILE_ACCEPT);
      input.addEventListener("change", (ev) => {
        if (input.dataset.normalized === "1") return;
        const file = input.files && input.files[0];
        if (!file) return;
        ev.stopImmediatePropagation();
        void prepareStudioFile(file).then((prepared) => {
          setIngestDropError("");
          input.dataset.normalized = "1";
          assignFileToInput(input, prepared);
          input.dataset.normalized = "";
        }).catch((err) => {
          input.value = "";
          setIngestDropError((err && err.message) || "Could not read that file.");
        });
      }, true);
    }
    bindDropTarget(zone, (file) => {
      void prepareStudioFile(file).then((prepared) => {
        setIngestDropError("");
        if (input) {
          input.dataset.normalized = "1";
          assignFileToInput(input, prepared);
          input.dataset.normalized = "";
          return;
        }
      }).catch((err) => {
        setIngestDropError((err && err.message) || "Could not read that file.");
      });
    });
  }

  async function queuePendingAttach(file) {
    if (state.uploadBusy) return;
    let prepared = file;
    try {
      prepared = await prepareStudioFile(file);
    } catch (err) {
      state.attachError = (err && err.message) || UPLOAD_HINT;
      refreshChatPanel();
      return;
    }
    file = prepared;
    const mime = mimeFromFile(file);
    if (!ALLOWED_MIME.has(mime)) {
      state.attachError = UPLOAD_HINT;
      refreshChatPanel();
      return;
    }
    if (!file.size) {
      state.attachError = "That file is empty.";
      refreshChatPanel();
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      state.attachError = "File must be between 1 byte and 50 MB.";
      refreshChatPanel();
      return;
    }
    state.pendingAttach = {
      file,
      name: file.name,
      size: file.size,
      mime,
      folder: (state.pendingAttach && state.pendingAttach.folder) || DEFAULT_UPLOAD_FOLDER,
    };
    state.attachError = "";
    state.uploadStatus = "";
    refreshChatPanel();
    if (String(mime).startsWith("video/") || String(mime).startsWith("audio/")) void startRawVideoEdit();
  }

  async function startRawVideoEdit() {
    const host = document.getElementById("studio-ops-panel");
    if (!host || state.uploadBusy) return;
    await sendEdit(host);
  }

  let externalUploads = 0;
  let workspaceCache = null;
  let uploadRefreshQueued = false;
  function uploadInFlight() {
    return Boolean(state.uploadBusy) || externalUploads > 0;
  }
  function noteUploadStart() {
    externalUploads += 1;
  }
  function noteUploadEnd() {
    externalUploads = Math.max(0, externalUploads - 1);
    if (!uploadInFlight()) queueUploadRefresh();
  }
  function queueUploadRefresh() {
    if (uploadRefreshQueued) return;
    uploadRefreshQueued = true;
    window.setTimeout(() => {
      uploadRefreshQueued = false;
      if (uploadInFlight()) return;
      void hydrate().then(() => {
        tick();
        const panel = document.getElementById("studio-ops-panel");
        if (!panel || !state.view || socialsEditorBusy() || panelEditorBusy()) return;
        if (state.phonePreview) return;
        backgroundRenderPanel();
      }).catch(() => {});
    }, 0);
  }

  async function uploadStudioFile(file, folder, onStatus, opts) {
    const prepared = await prepareStudioFile(file);
    const mime = mimeFromFile(prepared);
    if (!prepared.size) throw new Error("That file is empty.");
    if (prepared.size > MAX_UPLOAD_BYTES) throw new Error("File must be between 1 byte and 50 MB.");
    const uploadFolder = CLIP_FOLDERS.includes(folder) ? folder : DEFAULT_UPLOAD_FOLDER;
    const title = titleFromFilename(prepared.name);
    const vaultOnly = Boolean(opts && opts.vaultOnly);
    const report = (status) => { if (typeof onStatus === "function") onStatus(status); };
    state.uploadBusy = true;
    try {
      report("Preparing upload…");
      const meta = await readVideoMeta(prepared);
      const signed = await api("/api/clips/upload-url", {
        method: "POST",
        body: JSON.stringify({
          filename: prepared.name,
          mime,
          sizeBytes: prepared.size,
          folder: uploadFolder,
          title,
        }),
      });
      if (!signed.uploadUrl) throw new Error("Could not prepare clip upload.");
      report("Uploading 0%…");
      const uploaded = await putWithProgress(signed.uploadUrl, prepared, mime, (pct) => {
        report("Uploading " + pct + "%…");
      });
      if (!uploaded) throw new Error("Direct upload to storage failed. Please try a file under 50 MB.");
      report("Saving clip…");
      const complete = await api("/api/clips/upload-complete", {
        method: "POST",
        body: JSON.stringify({
          clipId: signed.clipId,
          storagePath: signed.storagePath,
          filename: prepared.name,
          mime,
          sizeBytes: prepared.size,
          folder: uploadFolder,
          title,
          durationSec: meta.durationSec,
          width: meta.width,
          height: meta.height,
          thumbBase64: meta.thumbBase64,
          vaultOnly,
        }),
      });
      applyWorkspacePayload(complete);
      const saved = (complete.rawVault || []).find((clip) => clip.id === complete.uploadedClipId)
        || (complete.clips || []).find((clip) => clip.id === complete.uploadedClipId)
        || { id: complete.uploadedClipId, title, status: vaultOnly ? "raw_vault" : "raw", folder: uploadFolder, mime, raw_url: "", rendered_url: "", storage_path: signed.storagePath, filename: prepared.name, size_bytes: prepared.size, tags: vaultOnly ? ["raw-vault"] : [] };
      const mapped = mapWorkspaceClip({
        ...saved,
        title: saved.title || title,
        status: saved.status || (vaultOnly ? "raw_vault" : "raw"),
        folder: saved.folder || uploadFolder,
        mime: saved.mime || mime,
        storage_path: saved.storage_path || signed.storagePath,
        filename: saved.filename || prepared.name,
        size_bytes: saved.size_bytes || prepared.size,
      });
      if (vaultOnly || isVaultOnlyClip(mapped)) {
        if (!(state.rawVault || []).some((clip) => clip.workspaceId === mapped.workspaceId || clip.id === mapped.id)) {
          state.rawVault = [mapped, ...(state.rawVault || [])];
        }
      } else if (!state.clips.some((clip) => clip.workspaceId === mapped.workspaceId || clip.id === mapped.id)) {
        state.clips = [mapped, ...(state.clips || [])];
        if (!(state.rawVault || []).some((clip) => clip.workspaceId === mapped.workspaceId || clip.id === mapped.id) && rawVaultKind(mapped)) {
          state.rawVault = [mapped, ...(state.rawVault || [])];
        }
      }
      return mapped;
    } finally {
      state.uploadBusy = false;
      if (!uploadInFlight()) queueUploadRefresh();
    }
  }

  async function uploadPendingAttach() {
    const pending = state.pendingAttach;
    if (!pending || !pending.file) return null;
    const folder = CLIP_FOLDERS.includes(pending.folder) ? pending.folder : DEFAULT_UPLOAD_FOLDER;
    state.videoWorkActive = true;
    state.liveProgressStartedAt = Date.now();
    setChatUploadUi("Preparing upload…", "");
    refreshChatPanel();
    try {
      const mapped = await uploadStudioFile(pending.file, folder, (status) => setChatUploadUi(status));
      state.chatClipId = mapped.workspaceId || mapped.id;
      state.chatClipTitle = mapped.title;
      state.pendingAttach = null;
      state.uploadStatus = "Uploaded " + pending.name;
      state.attachError = "";
      return mapped;
    } catch (err) {
      state.attachError = (err && err.message) || "Could not upload that file.";
      state.uploadStatus = "";
      throw err;
    }
  }

  let livePollTimer = 0;
  let liveTickTimer = 0;
  function stopLiveProgress() {
    if (livePollTimer) window.clearInterval(livePollTimer);
    if (liveTickTimer) window.clearInterval(liveTickTimer);
    livePollTimer = 0;
    liveTickTimer = 0;
  }
  function startLiveProgress() {
    stopLiveProgress();
    if (state.view !== "chat" || document.hidden || !chatWorkNeedsPoll()) return;
    const cadence = isAwaitingReply() ? 1500 : 3000;
    livePollTimer = window.setInterval(() => { void refreshChatHistory(); }, cadence);
    liveTickTimer = window.setInterval(() => {
      if (state.awaitingReplyAt && !isAwaitingReply()) {
        state.awaitingReplyAt = 0;
        if (chatWorkNeedsPoll()) startLiveProgress();
        else stopLiveProgress();
        refreshChatPanel();
        return;
      }
      if (!chatWorkNeedsPoll()) {
        stopLiveProgress();
        refreshChatPanel();
        return;
      }
      paintWorkingIndicator();
    }, 1000);
  }
  async function refreshChatHistory() {
    if (!tokenFromSession()) return;
    if (uploadInFlight()) return;
    const [studioResult, workspaceResult] = await Promise.allSettled([
      api("/api/studio/state"),
      api("/api/workspace"),
    ]);
    if (studioResult.status === "fulfilled") {
      const studio = studioResult.value;
      if (studio.edits) {
        state.edits = mergeChatEdits(state.edits, studio.edits);
        saveJson(LS_EDITS, state.edits);
      }
      if (Array.isArray(studio.jobs)) state.botJobs = studio.jobs;
      if (studio.botBridge) state.botBridge = studio.botBridge;
    }
    if (workspaceResult.status === "fulfilled") {
      const workspace = workspaceResult.value;
      applyWorkspacePayload(workspace);
      if (workspace.bot && Array.isArray(workspace.bot.jobs) && workspace.bot.jobs.length) {
        state.botJobs = workspace.bot.jobs;
      }
    }
    if (!(studioResult.status === "fulfilled" && studioResult.value && studioResult.value.edits)) {
      try {
        const data = await api("/api/studio/edits");
        if (data.edits) {
          state.edits = mergeChatEdits(state.edits, data.edits);
          saveJson(LS_EDITS, state.edits);
        }
      } catch { /* keep the local shared copy */ }
    }
    const thread = threadForClipId(state.chatClipId);
    if (state.awaitingReplyAt && threadHasBotReplySince(thread, state.awaitingReplyAt)) {
      state.awaitingReplyAt = 0;
    }
    if (!liveEditJob() && !isAwaitingReply()) {
      const timedOut = Boolean(state.liveProgressStartedAt) && (Date.now() - state.liveProgressStartedAt) >= 120000;
      if (currentThreadJobSettled() || !state.videoWorkActive || timedOut) {
        state.liveProgressStartedAt = 0;
        state.videoWorkActive = false;
      }
    }
    const panel = document.getElementById("studio-ops-panel");
    if (panel && (state.view === "chat" || state.view === "vault") && !state.uploadBusy) {
      backgroundRenderPanel();
    }
    if (state.view === "chat") {
      if (chatWorkNeedsPoll()) {
        if (!livePollTimer || isAwaitingReply()) startLiveProgress();
      } else {
        stopLiveProgress();
      }
    } else {
      stopLiveProgress();
    }
  }

  async function streamStudioEdit(payload, clipId) {
    const token = tokenFromSession();
    if (!token) throw new Error("Not signed in");
    const res = await fetch("/api/studio/edits", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "content-type": "application/json",
        accept: "text/event-stream",
      },
      body: JSON.stringify(payload),
      cache: "no-store",
    });
    if (!res.ok || !res.body) throw new Error("stream unavailable");
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let donePayload = null;
    const applyPartial = (text) => {
      const thread = (state.edits[clipId] || []).slice();
      const last = thread[thread.length - 1];
      if (last && last.role === "bot" && last.streaming) last.message = text;
      else thread.push({ role: "bot", senderName: "Command Studio", assignedBot: "Command Studio", message: text, streaming: true, createdAt: new Date().toISOString() });
      state.edits[clipId] = thread;
      const panel = document.getElementById("studio-ops-panel");
      if (panel) panel.dataset.sig = "";
      renderPanel();
    };
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const chunks = buffer.split("\n\n");
      buffer = chunks.pop() || "";
      for (const chunk of chunks) {
        const event = (chunk.match(/^event: (.+)$/m) || [])[1] || "message";
        const dataLine = (chunk.match(/^data: (.+)$/m) || [])[1];
        if (!dataLine) continue;
        const data = JSON.parse(dataLine);
        if (event === "token" && data.text) applyPartial(data.text);
        if (event === "done") donePayload = data;
        if (event === "error") throw new Error(data.error || "Chat failed");
      }
    }
    if (!donePayload) throw new Error("stream ended early");
    return donePayload;
  }

  async function sendEdit(host) {
    if (state.uploadBusy || state.sendingChat) return;
    const input = host.querySelector("#studio-ops-chat-input");
    let message = (input && input.value || "").trim();
    const pendingName = state.pendingAttach && state.pendingAttach.name;
    const pendingMime = (state.pendingAttach && state.pendingAttach.mime) || "";
    if (!message && !pendingName) return;
    state.sendingChat = true;
    if (pendingName) {
      try {
        await uploadPendingAttach();
      } catch {
        state.sendingChat = false;
        refreshChatPanel();
        return;
      }
      if (!message) message = (String(pendingMime).startsWith("audio/") ? "Uploaded raw audio: " : "Uploaded raw video: ") + pendingName;
    }
    const clipId = state.chatClipId || GENERAL_CLIP_ID;
    const clipTitle = state.chatClipTitle || GENERAL_CLIP_TITLE;
    const thread = threadForClipId(clipId).slice();
    const attachedClip = selectedChatClip();
    const attachedUrl = videoUrlForClip(attachedClip);
    thread.push({
      id: "local-" + Date.now(),
      pending: true,
      role: "founder",
      founder: founderName(),
      message,
      clipId,
      clipTitle,
      videoUrl: attachedUrl || undefined,
      videoClipId: (attachedClip && (attachedClip.workspaceId || attachedClip.id)) || undefined,
      createdAt: new Date().toISOString(),
    });
    state.edits[clipId] = thread;
    saveJson(LS_EDITS, state.edits);
    state.chatDraft = "";
    state.uploadStatus = "";
    state.awaitingReplyAt = Date.now();
    state.videoWorkActive = Boolean(pendingName || isVideoWorkPrompt(message));
    state.liveProgressStartedAt = state.videoWorkActive ? Date.now() : 0;
    state.refocusChat = true;
    state.stickChatBottom = true;
    startLiveProgress();
    const liveInput = document.querySelector("#studio-ops-chat-input");
    if (liveInput) {
      liveInput.value = "";
      autosizeChatInput(liveInput);
    }
    if (input && input !== liveInput) input.value = "";
    const panel = document.getElementById("studio-ops-panel");
    if (panel) panel.dataset.sig = "";
    renderPanel();
    try {
      const payload = {
        clipId,
        clipTitle,
        message,
        videoUrl: attachedUrl || undefined,
        clipAttached: Boolean(pendingName),
        rawUpload: Boolean(pendingName),
        filename: pendingName || (attachedClip && attachedClip.filename) || undefined,
      };
      let data = null;
      try {
        data = await streamStudioEdit(payload, clipId);
      } catch {
        data = await api("/api/studio/edits", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      if (Array.isArray(data.thread)) {
        state.edits[clipId] = data.thread;
        saveJson(LS_EDITS, state.edits);
      } else if (data.edits) {
        state.edits = mergeChatEdits(state.edits, data.edits);
        saveJson(LS_EDITS, state.edits);
      } else if (data.reply) {
        const next = (state.edits[clipId] || thread).filter((msg) => !(msg && msg.pending)).slice();
        next.push(data.reply);
        state.edits[clipId] = next;
        saveJson(LS_EDITS, state.edits);
      }
      if (data.tweakApplied) {
        try {
          const workspace = await api("/api/workspace");
          applyWorkspacePayload(workspace);
        } catch { /* keep the last clip copy */ }
      }
      const latest = state.edits[clipId] || [];
      if (data.reply || threadHasBotReplySince(latest, state.awaitingReplyAt || Date.now())) {
        state.awaitingReplyAt = 0;
      }
      if (data.videoWork) {
        state.videoWorkActive = true;
        if (!state.liveProgressStartedAt) state.liveProgressStartedAt = Date.now();
        startLiveProgress();
      } else {
        state.videoWorkActive = false;
        state.liveProgressStartedAt = 0;
      }
    } catch {
      state.awaitingReplyAt = 0;
      thread.push({
        role: "bot",
        senderName: "Command Studio",
        assignedBot: "Command Studio",
        message: "Couldn't send that just now. Try again.",
        createdAt: new Date().toISOString(),
      });
      state.edits[clipId] = thread;
      saveJson(LS_EDITS, state.edits);
    }
    const hostEl = document.getElementById("studio-ops-panel");
    if (hostEl) hostEl.dataset.sig = "";
    state.sendingChat = false;
    state.refocusChat = true;
    renderPanel();
  }

  function startMic(host) {
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const input = host.querySelector("#studio-ops-chat-input");
    if (!Rec || !input) {
      if (input) input.placeholder = "Mic is not available in this browser — type the change instead";
      return;
    }
    const rec = new Rec();
    rec.lang = "en-US";
    state.listening = true;
    const mic = host.querySelector("#studio-ops-mic");
    if (mic) {
      mic.textContent = "Listening";
      mic.classList.add("is-listening");
    }
    rec.onresult = (ev) => {
      const said = ev.results && ev.results[0] && ev.results[0][0] && ev.results[0][0].transcript;
      if (said) {
        input.value = (input.value ? input.value + " " : "") + said;
        state.chatDraft = input.value;
      }
    };
    rec.onend = () => {
      state.listening = false;
      const btn = document.getElementById("studio-ops-mic");
      if (btn) {
        btn.textContent = "Mic";
        btn.classList.remove("is-listening");
      }
    };
    rec.start();
  }

  function escapeHtml(s) {
    return String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function escapeAttr(s) { return escapeHtml(s); }

  function onDocClick(e) {
    const btn = e.target.closest && e.target.closest(".sidebar .nav-btn, .section-switch button");
    if (!btn) return;
    if (btn.id === NAV_SOCIALS || btn.id === NAV_POST || btn.id === NAV_CHAT || btn.id === NAV_VAULT) return;
    if (state.view) setOpsView(null);
  }

  function filterBotSection() {
    document.querySelectorAll(".bot-grid .bot-card").forEach((card) => {
      const name = ((card.querySelector("strong") && card.querySelector("strong").textContent) || "").trim();
      card.hidden = !isMarketingBotName(name);
      card.style.display = card.hidden ? "none" : "";
    });
    document.querySelectorAll(".panel.archived").forEach((panel) => {
      const name = ((panel.querySelector("strong") && panel.querySelector("strong").textContent) || "").trim();
      const hide = Boolean(name) && !isMarketingBotName(name);
      panel.hidden = hide;
      panel.style.display = hide ? "none" : "";
    });
    document.querySelectorAll("select").forEach((sel) => {
      if (sel.closest("#studio-ops-panel") || sel.closest("[data-personal-group]")) return;
      const options = [...sel.options];
      const looksLikeBotSelect = options.some((opt) => isMarketingBotName(opt.textContent) || isMarketingBotName(opt.value));
      if (!looksLikeBotSelect) return;
      options.forEach((opt) => {
        const label = (opt.textContent || "").trim();
        const value = (opt.value || "").trim();
        if (!label || label === "All active bots") return;
        if (isMarketingBotName(label) || isMarketingBotName(value)) {
          opt.hidden = false;
          opt.disabled = false;
          return;
        }
        opt.hidden = true;
        opt.disabled = true;
      });
    });
  }

  function installMarketingBotFetchFilter() {
    if (window.__bciMarketingBotFetchFilter) return;
    window.__bciMarketingBotFetchFilter = true;
    const originalFetch = window.fetch.bind(window);
    window.fetch = async function (input, init) {
      try {
        const url = typeof input === "string" ? input : (input && input.url) || "";
        if (/\/api\/clips\/upload-(url|complete)(?:\?|$)/.test(url) && init && typeof init.body === "string") {
          const body = JSON.parse(init.body);
          const fixed = mimeFromFile({ type: body.mime, name: body.filename });
          if (fixed && fixed !== body.mime) {
            init = { ...init, body: JSON.stringify({ ...body, mime: fixed }) };
          }
        }
      } catch { /* keep the original upload body */ }
      const reqUrl = typeof input === "string" ? input : (input && input.url) || "";
      const reqMethod = String((init && init.method) || (input && input.method) || "GET").toUpperCase();
      const isWorkspaceGet = reqMethod === "GET" && /\/api\/workspace(?:\?|$)/.test(reqUrl);
      if (isWorkspaceGet && uploadInFlight() && workspaceCache) {
        return workspaceCache.clone();
      }
      const startedUpload = reqMethod === "POST" && /\/api\/clips\/upload-url(?:\?|$)/.test(reqUrl) && !state.uploadBusy;
      if (startedUpload) noteUploadStart();
      let res;
      try {
        res = await originalFetch(input, init);
      } catch (err) {
        if (startedUpload) noteUploadEnd();
        if (reqMethod === "PUT" && /\/storage\/v1\/object\/upload\/sign\//.test(reqUrl) && !state.uploadBusy && externalUploads > 0) noteUploadEnd();
        throw err;
      }
      if (startedUpload && !res.ok) noteUploadEnd();
      if (reqMethod === "POST" && /\/api\/clips\/upload-complete(?:\?|$)/.test(reqUrl) && !state.uploadBusy && externalUploads > 0) noteUploadEnd();
      if (reqMethod === "PUT" && /\/storage\/v1\/object\/upload\/sign\//.test(reqUrl) && !state.uploadBusy && externalUploads > 0 && !res.ok) noteUploadEnd();
      if (isWorkspaceGet && res.ok) workspaceCache = res.clone();
      try {
        const url = typeof input === "string" ? input : (input && input.url) || "";
        if (!/\/api\/(workspace|studio\/state|studio\/socials)(?:\?|$)/.test(url)) return res;
        const data = await res.clone().json();
        if (data && data.learning && Array.isArray(data.learning.bots)) {
          data.learning.bots = filterMarketingBots(data.learning.bots);
        }
        if (data && Array.isArray(data.bots)) {
          data.bots = filterMarketingBotNames(data.bots);
        }
        return new Response(JSON.stringify(data), {
          status: res.status,
          statusText: res.statusText,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "private, no-store",
          },
        });
      } catch {
        return res;
      }
    };
  }

  let ticking = false;
  let lastChatKey = "";
  function tick() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      if (!document.querySelector(".studio") || !document.querySelector(".sidebar")) return;
      injectNav();
      injectHeaderPost();
      injectPostThisVideo();
      injectWatchButtons();
      injectClipCaptionEditors();
      filterBotSection();
      tidyStudioChrome();
      bindIngestDropzone();
      const stage = document.querySelector(".stage");
      if (!stage) return;
      if (state.view) stage.classList.add("studio-ops-open");
      else stage.classList.remove("studio-ops-open");
      const panel = document.getElementById("studio-ops-panel");
      const panelFocused = panel && panel.contains(document.activeElement);
      if (state.view) {
        if (!panel || panel.hidden || (panel.dataset.view !== state.view && !panelFocused)) renderPanel();
        else if ((state.view === "chat" || state.view === "vault") && !panelFocused) backgroundRenderPanel();
        else if (panel.parentElement !== stage) stage.appendChild(panel);
      } else if (panel && !panel.hidden) {
        renderPanel();
      }
      const chat = document.getElementById("studio-ops-chat");
      if (chat) {
        chat.innerHTML = "";
        chat.hidden = true;
      }
      lastChatKey = [state.view || "", state.chatClipId || ""].join("|");
    });
  }

  function boot() {
    installMarketingBotFetchFilter();
    bindStudioWatchClicks();
    document.addEventListener("click", onDocClick, true);
    const preventFileNav = (ev) => {
      if (!document.querySelector(".studio") && state.view !== "chat") return;
      if (!isFileDrag(ev)) return;
      ev.preventDefault();
      if (ev.type === "dragover" && ev.dataTransfer) ev.dataTransfer.dropEffect = "copy";
    };
    document.addEventListener("dragover", preventFileNav);
    document.addEventListener("drop", preventFileNav);
    document.addEventListener("pointerdown", () => { state.pointerBusy = true; }, true);
    document.addEventListener("pointerup", () => {
      window.setTimeout(() => { state.pointerBusy = false; }, 350);
    }, true);
    document.addEventListener("pointercancel", () => { state.pointerBusy = false; }, true);
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (state.phonePreview) {
        closePhonePreview();
        return;
      }
      if (state.view === "post" && state.postScheduleOpen) {
        closeSchedulePanel();
        return;
      }
      if (monitorPreviewOpen()) exitMonitorPreview();
    });
    const resumeStudio = () => {
      if (document.hidden) {
        stopLiveProgress();
        return;
      }
      void hydrate().then(() => {
        tick();
        const panel = document.getElementById("studio-ops-panel");
        if (panel && state.view && !socialsEditorBusy() && !panelEditorBusy()) {
          backgroundRenderPanel();
        }
        if (state.view === "chat") {
          void refreshChatHistory();
          startLiveProgress();
        }
      });
    };
    document.addEventListener("visibilitychange", resumeStudio);
    window.addEventListener("pageshow", resumeStudio);
    window.addEventListener("focus", resumeStudio);
    const obs = new MutationObserver(() => tick());
    obs.observe(document.documentElement, { childList: true, subtree: true });
    tick();
    let hydrated = false;
    let hydrating = false;
    const tryHydrate = () => {
      if (hydrated || hydrating || !document.querySelector(".studio")) return;
      if (!tokenFromSession()) return;
      hydrating = true;
      void hydrate().then(() => {
        hydrated = true;
        hydrating = false;
        tick();
        startStudioSync();
      }).catch(() => { hydrating = false; });
    };
    tryHydrate();
    const readyObs = new MutationObserver(() => tryHydrate());
    readyObs.observe(document.documentElement, { childList: true, subtree: true });
    const hydrateWait = window.setInterval(() => {
      if (hydrated) {
        window.clearInterval(hydrateWait);
        return;
      }
      tryHydrate();
    }, 400);
    window.BCIStudioOps = { state, setOpsView, hydrate, tick, assignedBot, openChatForClip };
  }

  let studioSyncTimer = 0;
  function startStudioSync() {
    if (studioSyncTimer) return;
    studioSyncTimer = window.setInterval(() => {
      if (document.hidden || !tokenFromSession() || !document.querySelector(".studio")) return;
      if (uploadInFlight()) return;
      void hydrate().then(() => {
        tick();
        const panel = document.getElementById("studio-ops-panel");
        if (!panel || !state.view || socialsEditorBusy() || panelEditorBusy()) return;
        if (state.phonePreview) return;
        if (state.view === "chat" && panel.contains(document.activeElement)) return;
        backgroundRenderPanel();
      });
    }, 4000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
