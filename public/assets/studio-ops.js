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
  const LS_SOCIALS = "bci.studio.socials";
  const LS_POSTS = "bci.studio.posts";
  const LS_EDITS = "bci.studio.edits";
  const NAV_SOCIALS = "studio-ops-nav-socials";
  const NAV_POST = "studio-ops-nav-post";
  const NAV_CHAT = "studio-ops-nav-chat";
  const NAV_WRAP = "studio-ops-nav-wrap";
  const HEADER_POST = "studio-ops-header-post";
  const HEADER_CHAT = "studio-ops-header-chat";
  const TEXT_POST_ID = "text-link-post";
  const GENERAL_CLIP_ID = "general-new-video";
  const GENERAL_CLIP_TITLE = "General / New Video";
  const CHAT_PLACEHOLDER = "Tell the bot how you want the video or what to switch...";
  const CHAT_CHIPS = ["Make the hook punchier", "Cut the pause at 0:04", "Swap the caption"];

  const state = {
    view: null,
    socials: normalizeSocials(loadJson(LS_SOCIALS, defaultSocials())),
    posts: loadJson(LS_POSTS, []),
    edits: loadJson(LS_EDITS, {}),
    bots: FALLBACK_BOTS.slice(),
    botBridge: null,
    me: null,
    chatClipId: GENERAL_CLIP_ID,
    chatClipTitle: GENERAL_CLIP_TITLE,
    postClipId: "",
    postClipTitle: "",
    chatOpen: true,
    chatDraft: "",
    clips: [],
    notice: "",
    postWarning: "",
    testResults: {},
    listening: false,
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
    groups.bci.platforms.facebook = connectedPlatform("@bciacquisitions", "https://www.facebook.com/bciacquisitions");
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
  function tokenFromSession() {
    try {
      for (let i = 0; i < sessionStorage.length; i++) {
        const key = sessionStorage.key(i) || "";
        if (!key.includes("auth-token")) continue;
        const parsed = JSON.parse(sessionStorage.getItem(key) || "null");
        const token = parsed?.access_token || parsed?.currentSession?.access_token;
        if (token) return token;
      }
    } catch { /* ignore */ }
    return null;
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
      clips.push({ id: clipIdFromTitle(clean), title: clean, url: (extra && extra.url) || clipUrlFromDom(clean), workspaceId: extra && extra.workspaceId });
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
    return [{ id: GENERAL_CLIP_ID, title: GENERAL_CLIP_TITLE }, ...collectClips({ allowEmpty: true })];
  }
  function formatChatTime(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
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
  function ensureClip() {
    const clips = chatClips();
    if (!state.chatClipId || !clips.some((c) => c.id === state.chatClipId)) {
      state.chatClipId = GENERAL_CLIP_ID;
      state.chatClipTitle = GENERAL_CLIP_TITLE;
    } else {
      const match = clips.find((c) => c.id === state.chatClipId);
      if (match) state.chatClipTitle = match.title;
    }
    return clips;
  }
  function postClips() {
    const clips = collectClips();
    return [{ id: TEXT_POST_ID, title: "Text / link post" }, ...clips];
  }
  function ensurePostClip() {
    const clips = postClips();
    if (!state.postClipId || !clips.some((c) => c.id === state.postClipId)) {
      const preferred = clips.find((c) => c.id === state.chatClipId) || clips[1] || clips[0];
      state.postClipId = preferred.id;
      state.postClipTitle = preferred.title;
    }
    return clips;
  }

  async function hydrate() {
    if (!document.querySelector(".studio")) return;
    if (!tokenFromSession()) return;
    try {
      const data = await api("/api/studio/state");
      if (data.socials) { state.socials = normalizeSocials(data.socials); saveJson(LS_SOCIALS, state.socials); }
      if (Array.isArray(data.posts)) { state.posts = data.posts; saveJson(LS_POSTS, state.posts); }
      if (data.edits) { state.edits = data.edits; saveJson(LS_EDITS, state.edits); }
      if (Array.isArray(data.bots) && data.bots.length) state.bots = filterMarketingBotNames(data.bots);
      if (data.botBridge) state.botBridge = data.botBridge;
      if (data.me) state.me = data.me;
      if (!state.botBridge) {
        try {
          const socials = await api("/api/studio/socials");
          if (socials.botBridge) state.botBridge = socials.botBridge;
        } catch { /* state payload is enough when present */ }
      }
    } catch {
      try {
        const me = await api("/api/me");
        state.me = me;
      } catch { /* local fallback */ }
    }
    try {
      const workspace = await api("/api/workspace");
      if (Array.isArray(workspace.clips)) {
        state.clips = workspace.clips
          .filter((clip) => clip && clip.title)
          .map((clip) => ({
            id: clipIdFromTitle(clip.title),
            title: String(clip.title).trim(),
            url: clip.rendered_url || clip.raw_url || "",
            workspaceId: clip.id,
          }));
      }
    } catch { /* clip list can still come from the page */ }
    try {
      const edits = await api("/api/studio/edits");
      if (edits.edits) { state.edits = edits.edits; saveJson(LS_EDITS, state.edits); }
    } catch { /* shared history stays on the last local copy */ }
  }

  function setOpsView(view, clip) {
    if (view !== state.view) state.notice = "";
    state.view = view;
    if (clip && clip.id) {
      state.postClipId = clip.id;
      state.postClipTitle = clip.title || clip.id;
      state.chatClipId = clip.id;
      state.chatClipTitle = clip.title || clip.id;
    }
    const stage = document.querySelector(".stage");
    if (!stage) return;
    if (view) stage.classList.add("studio-ops-open");
    else stage.classList.remove("studio-ops-open");
    document.querySelectorAll(".sidebar .nav-btn").forEach((btn) => {
      if (btn.id === NAV_SOCIALS) btn.classList.toggle("active", view === "socials");
      if (btn.id === NAV_POST) btn.classList.toggle("active", view === "post");
      if (btn.id === NAV_CHAT) btn.classList.toggle("active", view === "chat");
      if (view && btn.id !== NAV_SOCIALS && btn.id !== NAV_POST && btn.id !== NAV_CHAT) btn.classList.remove("active");
    });
    const headerBtn = document.getElementById(HEADER_POST);
    if (headerBtn) headerBtn.classList.toggle("is-active", view === "post");
    const headerChat = document.getElementById(HEADER_CHAT);
    if (headerChat) headerChat.classList.toggle("is-active", view === "chat");
    const panel = document.getElementById("studio-ops-panel");
    if (panel) panel.dataset.sig = "";
    const chat = document.getElementById("studio-ops-chat");
    if (chat) chat.dataset.sig = "";
    renderPanel();
    renderChat();
    injectPostThisVideo();
    if (view === "chat") void refreshChatHistory();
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
      const chat = document.createElement("button");
      chat.type = "button";
      chat.id = NAV_CHAT;
      chat.className = "nav-btn studio-ops-nav-chat";
      chat.innerHTML = "Video Edit Chat";
      chat.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); setOpsView("chat"); });
      wrap.appendChild(label);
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
      if (post) wrap.insertBefore(chat, post);
      else wrap.appendChild(chat);
    }
    if (state.view) {
      const socials = document.getElementById(NAV_SOCIALS);
      const post = document.getElementById(NAV_POST);
      const chat = document.getElementById(NAV_CHAT);
      if (socials) socials.classList.toggle("active", state.view === "socials");
      if (post) post.classList.toggle("active", state.view === "post");
      if (chat) chat.classList.toggle("active", state.view === "chat");
    }
  }

  function injectHeaderPost() {
    const topbar = document.querySelector(".topbar");
    if (!topbar) return;
    const topRight = topbar.querySelector(".top-right");
    if (!document.getElementById(HEADER_CHAT)) {
      const chatBtn = document.createElement("button");
      chatBtn.type = "button";
      chatBtn.id = HEADER_CHAT;
      chatBtn.className = "amber-btn studio-ops-header-chat";
      chatBtn.textContent = "Chat to Edit";
      chatBtn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); setOpsView("chat"); });
      if (topRight) topRight.insertBefore(chatBtn, topRight.firstChild);
      else topbar.appendChild(chatBtn);
    }
    if (!document.getElementById(HEADER_POST)) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.id = HEADER_POST;
      btn.className = "amber-btn studio-ops-header-post";
      btn.textContent = "Post & Schedule";
      btn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); setOpsView("post"); });
      const chatBtn = document.getElementById(HEADER_CHAT);
      if (topRight) topRight.insertBefore(btn, chatBtn ? chatBtn.nextSibling : topRight.firstChild);
      else topbar.appendChild(btn);
    }
  }

  function selectedClipFromCard(card) {
    const title = ((card && card.querySelector("strong") && card.querySelector("strong").textContent) || "").trim();
    if (!title) return null;
    return { id: clipIdFromTitle(title), title };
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

    const heading = view === "cutting"
      ? document.querySelector(".cutting-layout .panel h3")
      : document.querySelector(".library-mosaic h3, .library-grid") && (document.querySelector(".library-mosaic h3") || document.querySelector(".stage h3"));
    const host = heading && heading.parentElement;
    if (host && !host.querySelector(".studio-ops-chat-this-view")) {
      const chatBtn = document.createElement("button");
      chatBtn.type = "button";
      chatBtn.className = "amber-btn studio-ops-chat-this studio-ops-chat-this-view";
      chatBtn.textContent = "Chat to Edit";
      chatBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        openChatForClip();
      });
      host.appendChild(chatBtn);
    }
    if (host && !host.querySelector(".studio-ops-post-this-view")) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "amber-btn studio-ops-post-this studio-ops-post-this-view";
      btn.textContent = "Post This Video";
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        openPostForClip();
      });
      host.appendChild(btn);
    }

    const cards = view === "cutting"
      ? document.querySelectorAll(".cutting-layout .cut-card, .cutting-layout .clip-slot")
      : document.querySelectorAll(".library-mosaic .library-card, .library-grid .library-card");
    cards.forEach((card) => {
      if (card.style.visibility === "hidden") return;
      if (!card.querySelector(".studio-ops-chat-this-card")) {
        card.appendChild(makeCardAction("studio-ops-chat-this studio-ops-chat-this-card", "Chat to Edit", (e) => {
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
    const samuelBot = (state.socials.groups.samuel && state.socials.groups.samuel.bot) || "";
    const caseyBot = (state.socials.groups.casey && state.socials.groups.casey.bot) || "";
    const thread = state.edits[state.chatClipId] || [];
    const lastMsg = thread[thread.length - 1] || {};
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
      state.chatClipId || "",
      String(thread.length),
      lastMsg.id || lastMsg.createdAt || "",
      chatClips().map((c) => c.id).join(","),
      state.listening ? "1" : "0",
    ].join("|");
    if (host.dataset.view === state.view && host.dataset.sig === signature && host.innerHTML) return;
    const draftEl = host.querySelector("#studio-ops-chat-input");
    if (draftEl) state.chatDraft = draftEl.value;
    host.dataset.view = state.view;
    host.dataset.sig = signature;
    if (state.view === "socials") host.innerHTML = socialsHtml();
    if (state.view === "post") host.innerHTML = postHtml();
    if (state.view === "chat") host.innerHTML = chatHtml();
    bindPanel(host);
    if (state.view === "chat") {
      bindChat(host);
      const threadEl = host.querySelector("#studio-ops-thread");
      if (threadEl) threadEl.scrollTop = threadEl.scrollHeight;
      const input = host.querySelector("#studio-ops-chat-input");
      if (input && state.chatDraft) input.value = state.chatDraft;
    }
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
      <p class="meta studio-ops-personal-hint">Add your own bot here. This list stays personal to ${escapeHtml(g.label)}.${data.webhookUrl ? "" : " Add webhook URL in Socials &amp; Bots for live auto-dispatch."}</p>
      ${data.bot ? `<div class="studio-ops-test-row"><label class="studio-ops-status is-on"><i></i>Connected</label></div>` : ""}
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
      const bridgeLabel = "Social Media Manager: Connected";
      const botControl = g.lockedBot
        ? `<div class="studio-ops-bot-row"><p class="meta">Bot connection</p><strong>${g.lockedBot}</strong></div>
           <div class="studio-ops-test-row">
             ${botConnected ? `<label class="studio-ops-status is-on"><i></i>Connected</label>` : ""}
             <span class="meta">${escapeHtml(bridgeLabel)}</span>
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
        <p>Save the company and founder accounts, then connect the bot that posts for each group. BCI Company and Joe's Socials stay on Social Media Manager. Samuel and Casey add their own personal bots.</p>
      </div>
      <div class="studio-ops-grid">${groups}</div>
      <div class="panel">
        <h3>Bot Connections</h3>
        <p class="muted">BCI Company → Social Media Manager · Joe's Socials → Social Media Manager · Samuel and Casey pick or add their own personal bots.</p>
        <div class="studio-ops-savebar">
          <button type="button" class="amber-btn" id="studio-ops-save-socials">Save socials &amp; bots</button>
          <span class="meta" id="studio-ops-socials-note">${escapeHtml(state.notice || "Saves instantly on this device and syncs to the studio.")}</span>
        </div>
      </div>`;
  }

  function postHtml() {
    const clips = ensurePostClip();
    const posts = (state.posts || []).map((p) => `<div class="studio-ops-post">
        <strong>${escapeHtml(p.accountLabel || p.accountGroup)} · ${escapeHtml((p.platforms || []).join(", "))}</strong>
        <div class="meta">${escapeHtml(postStatusText(p))} · bot ${escapeHtml(p.assignedBot || p.botName || "")} · requested by ${escapeHtml(p.requested_by || p.requestedBy || "")}</div>
        <div class="meta">${escapeHtml(p.clipTitle || "")}${p.scheduledFor || p.scheduledAt ? " · " + new Date(p.scheduledFor || p.scheduledAt).toLocaleString() : ""}</div>
        <p class="muted">${escapeHtml((p.targets || []).map((t) => (t.handle || t.url || t.platform)).join(" · "))}</p>
        <p class="muted">${escapeHtml(p.caption || "")} ${escapeHtml(p.hashtags || "")}</p>
        ${p.hint ? `<p class="meta">${escapeHtml(p.hint)}</p>` : ""}
        ${canRetryPost(p) ? `<button type="button" class="ghost" data-retry-post="${escapeAttr(p.id)}">Retry Dispatch</button>` : ""}
      </div>`).join("") || `<p class="studio-ops-empty">No queued or scheduled posts yet. Nothing goes out until a founder clicks Post Now or Schedule.</p>`;
    const warning = state.postWarning
      ? `<div class="studio-ops-warning" id="studio-ops-post-warning">${escapeHtml(state.postWarning)} <button type="button" class="ghost" id="studio-ops-open-socials">Open Socials &amp; Bots</button></div>`
      : "";
    return `<div class="panel hero-copy">
        <h2>Post &amp; Schedule</h2>
        <p>Joe, Samuel, and Casey can post through any of the four account groups. The studio never posts on its own.</p>
      </div>
      ${warning}
      <div class="panel">
        <h3>Publish from the studio</h3>
        <div class="form-grid">
          <label class="meta">Account group
            <select id="studio-ops-account">
              ${GROUPS.map((g) => `<option value="${g.id}">${g.label}</option>`).join("")}
            </select>
          </label>
          <label class="meta">Video
            <select id="studio-ops-clip">
              ${clips.map((c) => `<option value="${escapeAttr(c.id)}" ${c.id === state.postClipId ? "selected" : ""}>${escapeHtml(c.title)}</option>`).join("")}
            </select>
          </label>
        </div>
        <label class="meta studio-ops-link-row" id="studio-ops-link-row" ${state.postClipId === TEXT_POST_ID ? "" : "hidden"}>Link (optional)
          <input id="studio-ops-link" placeholder="https://">
        </label>
        <p class="meta" id="studio-ops-bot-line" style="margin-top:8px">Handled by ${escapeHtml(assignedBot("bci"))} · requested by ${escapeHtml(founderName())}</p>
        <div class="studio-ops-platforms" id="studio-ops-platform-picks">
          ${PLATFORMS.map((p) => `<label><input type="checkbox" value="${p.id}" checked> ${p.label}</label>`).join("")}
        </div>
        <label class="meta" style="display:grid;gap:4px;margin-top:8px">Caption
          <textarea id="studio-ops-caption" placeholder="Write the caption"></textarea>
        </label>
        <label class="meta" style="display:grid;gap:4px;margin-top:8px">Hashtags
          <input id="studio-ops-hashtags" placeholder="#bci #capital">
        </label>
        <div class="form-grid" style="margin-top:8px">
          <label class="meta">Schedule date
            <input type="date" id="studio-ops-date">
          </label>
          <label class="meta">Schedule time
            <input type="time" id="studio-ops-time">
          </label>
        </div>
        <div class="row-actions">
          <button type="button" class="amber-btn" id="studio-ops-post-now">Post Now</button>
          <button type="button" class="ghost" id="studio-ops-schedule">Schedule</button>
          <span class="meta" id="studio-ops-post-note">${escapeHtml(state.notice || "")}</span>
        </div>
      </div>
      <div class="panel">
        <h3>Queued / Scheduled Posts</h3>
        <div class="studio-ops-post-list">${posts}</div>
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
    const account = host.querySelector("#studio-ops-account");
    if (account) {
      account.addEventListener("change", () => {
        const line = host.querySelector("#studio-ops-bot-line");
        if (line) line.textContent = "Handled by " + assignedBot(account.value) + " · requested by " + founderName();
      });
    }
    const clip = host.querySelector("#studio-ops-clip");
    if (clip) {
      clip.addEventListener("change", () => {
        state.postClipId = clip.value;
        state.postClipTitle = clip.options[clip.selectedIndex] ? clip.options[clip.selectedIndex].textContent : "";
        const linkRow = host.querySelector("#studio-ops-link-row");
        if (linkRow) linkRow.hidden = clip.value !== TEXT_POST_ID;
      });
    }
    const postNow = host.querySelector("#studio-ops-post-now");
    if (postNow) postNow.addEventListener("click", () => void submitPost(host, "post_now"));
    const schedule = host.querySelector("#studio-ops-schedule");
    if (schedule) schedule.addEventListener("click", () => void submitPost(host, "schedule"));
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
    const accountGroup = host.querySelector("#studio-ops-account").value;
    const clipSel = host.querySelector("#studio-ops-clip");
    const clipId = clipSel.value;
    const clipTitle = clipSel.options[clipSel.selectedIndex] ? clipSel.options[clipSel.selectedIndex].textContent : "Studio video";
    const platforms = [...host.querySelectorAll("#studio-ops-platform-picks input:checked")].map((el) => el.value);
    const caption = host.querySelector("#studio-ops-caption").value.trim();
    const hashtags = host.querySelector("#studio-ops-hashtags").value.trim();
    const link = (host.querySelector("#studio-ops-link") && host.querySelector("#studio-ops-link").value.trim()) || "";
    const date = host.querySelector("#studio-ops-date").value;
    const time = host.querySelector("#studio-ops-time").value;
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
    } catch (err) {
      state.testResults[groupId] = "Dispatch failed: " + ((err && err.message) || "Could not reach the studio");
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

  function chatHtml() {
    const clips = ensureClip();
    const thread = state.edits[state.chatClipId] || [];
    const bubbles = thread.length
      ? thread.map(bubbleHtml).join("")
      : `<div class="studio-ops-bubble bot">Hi ${escapeHtml(founderName())}. Tell me how you want ${escapeHtml(state.chatClipTitle)} to look, or anything you want switched.<span class="meta">Creative Designer</span></div>`;
    return `<div class="panel studio-ops-chat studio-ops-chat-view">
      <div class="studio-ops-chat-head">
        <div>
          <h2>Video Edit Chat</h2>
          <p class="studio-ops-chat-sub">Tell the bot how you want the video to look or anything you want switched.</p>
        </div>
        <label class="meta studio-ops-chat-picker">Video
          <select id="studio-ops-chat-clip">${clips.map((c) => `<option value="${escapeAttr(c.id)}" ${c.id === state.chatClipId ? "selected" : ""}>${escapeHtml(c.title)}</option>`).join("")}</select>
        </label>
      </div>
      <div class="studio-ops-thread" id="studio-ops-thread">${bubbles}</div>
      <div class="studio-ops-chat-chips" aria-hidden="true">
        ${CHAT_CHIPS.map((chip) => `<button type="button" class="studio-ops-chip" data-chip="${escapeAttr(chip)}">${escapeHtml(chip)}</button>`).join("")}
      </div>
      <form class="studio-ops-composer" id="studio-ops-composer">
        <textarea id="studio-ops-chat-input" rows="1" placeholder="${escapeAttr(CHAT_PLACEHOLDER)}"></textarea>
        <button type="button" class="ghost${state.listening ? " is-listening" : ""}" id="studio-ops-mic">${state.listening ? "Listening" : "Mic"}</button>
        <button type="submit" class="amber-btn">Send</button>
      </form>
    </div>`;
  }

  function bubbleHtml(msg) {
    const role = msg.role === "founder" ? "founder" : "bot";
    const who = role === "founder" ? (msg.founder || founderName()) : (msg.assignedBot || "Creative Designer");
    const when = formatChatTime(msg.createdAt);
    return `<div class="studio-ops-bubble ${role}">${escapeHtml(msg.message || "")}<span class="meta">${escapeHtml(who)}${when ? " · " + escapeHtml(when) : ""}</span></div>`;
  }

  function bindChat(host) {
    const clip = host.querySelector("#studio-ops-chat-clip");
    if (clip) clip.addEventListener("change", () => {
      state.chatClipId = clip.value;
      state.chatClipTitle = clip.options[clip.selectedIndex].textContent;
      host.dataset.sig = "";
      renderPanel();
      void refreshChatHistory();
    });
    const form = host.querySelector("#studio-ops-composer");
    if (form) form.addEventListener("submit", (e) => { e.preventDefault(); void sendEdit(host); });
    const input = host.querySelector("#studio-ops-chat-input");
    if (input) {
      input.addEventListener("input", () => { state.chatDraft = input.value; });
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
  }

  async function refreshChatHistory() {
    if (!tokenFromSession()) return;
    try {
      const data = await api("/api/studio/edits");
      if (data.edits) {
        state.edits = data.edits;
        saveJson(LS_EDITS, state.edits);
        const panel = document.getElementById("studio-ops-panel");
        if (panel && state.view === "chat" && !panel.contains(document.activeElement)) {
          panel.dataset.sig = "";
          renderPanel();
        }
      }
    } catch { /* keep the local shared copy */ }
  }

  async function sendEdit(host) {
    const input = host.querySelector("#studio-ops-chat-input");
    const message = (input && input.value || "").trim();
    if (!message) return;
    const clipId = state.chatClipId || GENERAL_CLIP_ID;
    const clipTitle = state.chatClipTitle || GENERAL_CLIP_TITLE;
    const thread = state.edits[clipId] ? state.edits[clipId].slice() : [];
    thread.push({ role: "founder", founder: founderName(), message, clipId, clipTitle, createdAt: new Date().toISOString() });
    thread.push({
      role: "bot",
      assignedBot: "Creative Designer",
      message: "Got it. Logging this for Creative Designer on “" + clipTitle + "”…",
      createdAt: new Date().toISOString(),
    });
    state.edits[clipId] = thread;
    saveJson(LS_EDITS, state.edits);
    if (input) input.value = "";
    state.chatDraft = "";
    const panel = document.getElementById("studio-ops-panel");
    if (panel) panel.dataset.sig = "";
    renderPanel();
    try {
      const data = await api("/api/studio/edits", {
        method: "POST",
        body: JSON.stringify({ clipId, clipTitle, message }),
      });
      if (Array.isArray(data.thread)) {
        state.edits[clipId] = data.thread;
        saveJson(LS_EDITS, state.edits);
      } else if (data.edits) {
        state.edits = data.edits;
        saveJson(LS_EDITS, state.edits);
      } else {
        thread[thread.length - 1] = {
          role: "bot",
          assignedBot: "Creative Designer",
          message: data.confirmation || "Logged your edit request.",
          createdAt: new Date().toISOString(),
        };
        state.edits[clipId] = thread;
        saveJson(LS_EDITS, state.edits);
      }
    } catch {
      thread[thread.length - 1] = {
        role: "bot",
        assignedBot: "Creative Designer",
        message: "Logged on this device for " + clipTitle + ". The studio will sync this edit request when the connection is back.",
        createdAt: new Date().toISOString(),
      };
      state.edits[clipId] = thread;
      saveJson(LS_EDITS, state.edits);
    }
    const hostEl = document.getElementById("studio-ops-panel");
    if (hostEl) hostEl.dataset.sig = "";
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
    if (btn.id === NAV_SOCIALS || btn.id === NAV_POST || btn.id === NAV_CHAT) return;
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
      const res = await originalFetch(input, init);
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
      filterBotSection();
      const stage = document.querySelector(".stage");
      if (!stage) return;
      if (state.view) stage.classList.add("studio-ops-open");
      else stage.classList.remove("studio-ops-open");
      const panel = document.getElementById("studio-ops-panel");
      const panelFocused = panel && panel.contains(document.activeElement);
      if (state.view) {
        if (!panel || panel.hidden || (panel.dataset.view !== state.view && !panelFocused)) renderPanel();
        else if (state.view === "chat" && !panelFocused) renderPanel();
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
    document.addEventListener("click", onDocClick, true);
    const obs = new MutationObserver(() => tick());
    obs.observe(document.documentElement, { childList: true, subtree: true });
    tick();
    let hydrated = false;
    const tryHydrate = () => {
      if (hydrated || !document.querySelector(".studio")) return;
      hydrated = true;
      void hydrate().then(() => tick());
    };
    tryHydrate();
    const readyObs = new MutationObserver(() => tryHydrate());
    readyObs.observe(document.documentElement, { childList: true, subtree: true });
    window.BCIStudioOps = { state, setOpsView, hydrate, tick, assignedBot, openChatForClip };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
