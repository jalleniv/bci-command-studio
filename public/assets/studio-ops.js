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
    "Creative Designer", "Content Strategist", "Content Creator", "Social Media Manager",
    "Brand Strategist", "Trend Scout", "Content Research Analyst", "Paid Ads Manager",
    "Harvey Spector", "email assisstant", "Legal & Funding", "finances & Legal",
    "outreach assistant", "Meeting Prep Buddy", "Pitch And Call Coach",
    "Landing Page Copy Critic", "Community Operations Manager", "Customer Proof Desk",
    "dr eggbot", "Personal Brand", "Social Risk Cleaner",
  ];
  const LS_SOCIALS = "bci.studio.socials";
  const LS_POSTS = "bci.studio.posts";
  const LS_EDITS = "bci.studio.edits";
  const NAV_SOCIALS = "studio-ops-nav-socials";
  const NAV_POST = "studio-ops-nav-post";

  const state = {
    view: null,
    socials: loadJson(LS_SOCIALS, defaultSocials()),
    posts: loadJson(LS_POSTS, []),
    edits: loadJson(LS_EDITS, {}),
    bots: FALLBACK_BOTS.slice(),
    me: null,
    chatClipId: "",
    chatClipTitle: "",
    chatOpen: true,
    notice: "",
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
  function defaultSocials() {
    const groups = {};
    for (const g of GROUPS) {
      const platforms = {};
      for (const p of PLATFORMS) platforms[p.id] = { handle: "", url: "", connected: false };
      groups[g.id] = { id: g.id, label: g.label, bot: g.lockedBot || "", botLocked: Boolean(g.lockedBot), platforms };
    }
    return { groups };
  }
  function assignedBot(groupId) {
    if (groupId === "bci" || groupId === "joe") return "Social Media Manager";
    const bot = state.socials?.groups?.[groupId]?.bot;
    return (bot && String(bot).trim()) || "Choose a bot in Socials & Bots";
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
    return null;
  }
  function collectClips() {
    const clips = [];
    const seen = new Set();
    document.querySelectorAll(".clip-slot strong, .clip-row strong, .library-card strong").forEach((el) => {
      const title = (el.textContent || "").trim();
      if (!title || seen.has(title)) return;
      seen.add(title);
      clips.push({ id: title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60) || "clip", title });
    });
    const desk = document.querySelector(".sample-tag");
    const deskTitle = document.querySelector(".cutting-layout .panel:last-child h3, .panel h3");
    if (desk && /ON THE DESK/i.test(desk.textContent || "") && deskTitle) {
      const title = (deskTitle.textContent || "").trim();
      if (title && !seen.has(title)) clips.unshift({ id: title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60), title });
    }
    if (clips.length === 0) clips.push({ id: "studio-video", title: "Current studio video" });
    return clips;
  }
  function ensureClip() {
    const clips = collectClips();
    if (!state.chatClipId || !clips.some((c) => c.id === state.chatClipId)) {
      state.chatClipId = clips[0].id;
      state.chatClipTitle = clips[0].title;
    }
    return clips;
  }

  async function hydrate() {
    if (!document.querySelector(".studio")) return;
    if (!tokenFromSession()) return;
    try {
      const data = await api("/api/studio/state");
      if (data.socials) { state.socials = data.socials; saveJson(LS_SOCIALS, state.socials); }
      if (Array.isArray(data.posts)) { state.posts = data.posts; saveJson(LS_POSTS, state.posts); }
      if (data.edits) { state.edits = data.edits; saveJson(LS_EDITS, state.edits); }
      if (Array.isArray(data.bots) && data.bots.length) state.bots = data.bots;
      if (data.me) state.me = data.me;
    } catch {
      try {
        const me = await api("/api/me");
        state.me = me;
      } catch { /* local fallback */ }
    }
  }

  function setOpsView(view) {
    state.view = view;
    const stage = document.querySelector(".stage");
    if (!stage) return;
    if (view) stage.classList.add("studio-ops-open");
    else stage.classList.remove("studio-ops-open");
    document.querySelectorAll(".sidebar .nav-btn").forEach((btn) => {
      if (btn.id === NAV_SOCIALS) btn.classList.toggle("active", view === "socials");
      if (btn.id === NAV_POST) btn.classList.toggle("active", view === "post");
      if (view && btn.id !== NAV_SOCIALS && btn.id !== NAV_POST) btn.classList.remove("active");
    });
    const panel = document.getElementById("studio-ops-panel");
    if (panel) panel.dataset.sig = "";
    const chat = document.getElementById("studio-ops-chat");
    if (chat) chat.dataset.sig = "";
    renderPanel();
    renderChat();
  }

  function injectNav() {
    const sidebar = document.querySelector(".sidebar");
    if (!sidebar) return;
    const today = sidebar.querySelector(".today-list");
    if (!document.getElementById(NAV_SOCIALS)) {
      const label = document.createElement("div");
      label.className = "studio-ops-nav-label";
      label.id = "studio-ops-nav-label";
      label.textContent = "Studio tools";
      const socials = document.createElement("button");
      socials.type = "button";
      socials.id = NAV_SOCIALS;
      socials.className = "nav-btn";
      socials.innerHTML = "Socials &amp; Bots";
      socials.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); setOpsView("socials"); });
      const post = document.createElement("button");
      post.type = "button";
      post.id = NAV_POST;
      post.className = "nav-btn";
      post.innerHTML = "Post &amp; Schedule";
      post.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); setOpsView("post"); });
      if (today) {
        sidebar.insertBefore(label, today);
        sidebar.insertBefore(socials, today);
        sidebar.insertBefore(post, today);
      } else {
        sidebar.appendChild(label);
        sidebar.appendChild(socials);
        sidebar.appendChild(post);
      }
    }
    if (state.view) {
      const socials = document.getElementById(NAV_SOCIALS);
      const post = document.getElementById(NAV_POST);
      if (socials) socials.classList.toggle("active", state.view === "socials");
      if (post) post.classList.toggle("active", state.view === "post");
    }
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
    const signature = state.view + "|" + (state.notice || "") + "|" + ((state.posts && state.posts[0] && state.posts[0].id) || "");
    if (host.dataset.view === state.view && host.dataset.sig === signature && host.innerHTML) return;
    host.dataset.view = state.view;
    host.dataset.sig = signature;
    if (state.view === "socials") host.innerHTML = socialsHtml();
    if (state.view === "post") host.innerHTML = postHtml();
    bindPanel(host);
  }

  function socialsHtml() {
    const groups = GROUPS.map((g) => {
      const data = state.socials.groups[g.id] || defaultSocials().groups[g.id];
      const platforms = PLATFORMS.map((p) => {
        const row = (data.platforms && data.platforms[p.id]) || { handle: "", url: "", connected: false };
        return `<div class="studio-ops-platform">
          <span class="plat-name">${p.label}</span>
          <input data-group="${g.id}" data-platform="${p.id}" data-field="handle" placeholder="@handle" value="${escapeAttr(row.handle || "")}">
          <input data-group="${g.id}" data-platform="${p.id}" data-field="url" placeholder="https://" value="${escapeAttr(row.url || "")}">
          <label class="studio-ops-status ${row.connected ? "is-on" : ""}"><i></i>
            <input type="checkbox" data-group="${g.id}" data-platform="${p.id}" data-field="connected" ${row.connected ? "checked" : ""}>
            ${row.connected ? "Connected" : "Not connected"}
          </label>
        </div>`;
      }).join("");
      const botControl = g.lockedBot
        ? `<strong>${g.lockedBot}</strong>`
        : `<select data-bot-group="${g.id}">
            <option value="">Select a bot</option>
            ${state.bots.map((b) => `<option value="${escapeAttr(b)}" ${data.bot === b ? "selected" : ""}>${escapeHtml(b)}</option>`).join("")}
          </select>`;
      return `<div class="studio-ops-group">
        <h3>${g.label}</h3>
        ${platforms}
        <div class="studio-ops-bot-row">
          <p class="meta">Bot connection</p>
          ${botControl}
        </div>
      </div>`;
    }).join("");
    return `<div class="panel hero-copy">
        <h2>Socials &amp; Bots</h2>
        <p>Save the company and founder accounts, then connect the bot that posts for each group. BCI Company and Joe's Socials stay on Social Media Manager.</p>
      </div>
      <div class="studio-ops-grid">${groups}</div>
      <div class="panel">
        <h3>Bot Connections</h3>
        <p class="muted">BCI Company → Social Media Manager · Joe's Socials → Social Media Manager · Samuel and Casey pick their own bots.</p>
        <div class="studio-ops-savebar">
          <button type="button" class="amber-btn" id="studio-ops-save-socials">Save socials &amp; bots</button>
          <span class="meta" id="studio-ops-socials-note">${escapeHtml(state.notice || "Saves instantly on this device and syncs to the studio.")}</span>
        </div>
      </div>`;
  }

  function postHtml() {
    ensureClip();
    const clips = collectClips();
    const posts = (state.posts || []).map((p) => `<div class="studio-ops-post">
        <strong>${escapeHtml(p.accountLabel || p.accountGroup)} · ${escapeHtml((p.platforms || []).join(", "))}</strong>
        <div class="meta">${escapeHtml(p.status || "queued")} · bot ${escapeHtml(p.botName || "")} · requested by ${escapeHtml(p.requested_by || p.requestedBy || "")}</div>
        <div class="meta">${escapeHtml(p.clipTitle || "")}${p.scheduledFor ? " · " + new Date(p.scheduledFor).toLocaleString() : ""}</div>
        <p class="muted">${escapeHtml(p.caption || "")} ${escapeHtml(p.hashtags || "")}</p>
      </div>`).join("") || `<p class="studio-ops-empty">No queued or scheduled posts yet. Nothing goes out until a founder clicks Post Now or Schedule.</p>`;
    return `<div class="panel hero-copy">
        <h2>Post &amp; Schedule</h2>
        <p>Joe, Samuel, and Casey can post through any of the four account groups. The studio never posts on its own.</p>
      </div>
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
              ${clips.map((c) => `<option value="${escapeAttr(c.id)}" ${c.id === state.chatClipId ? "selected" : ""}>${escapeHtml(c.title)}</option>`).join("")}
            </select>
          </label>
        </div>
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
    const account = host.querySelector("#studio-ops-account");
    if (account) {
      account.addEventListener("change", () => {
        const line = host.querySelector("#studio-ops-bot-line");
        if (line) line.textContent = "Handled by " + assignedBot(account.value) + " · requested by " + founderName();
      });
    }
    const postNow = host.querySelector("#studio-ops-post-now");
    if (postNow) postNow.addEventListener("click", () => void submitPost(host, "post_now"));
    const schedule = host.querySelector("#studio-ops-schedule");
    if (schedule) schedule.addEventListener("click", () => void submitPost(host, "schedule"));
  }

  function readSocialsFromDom(host) {
    const next = defaultSocials();
    host.querySelectorAll("[data-group][data-platform][data-field]").forEach((el) => {
      const group = next.groups[el.getAttribute("data-group")];
      const plat = group && group.platforms[el.getAttribute("data-platform")];
      if (!plat) return;
      const field = el.getAttribute("data-field");
      if (field === "connected") plat.connected = Boolean(el.checked);
      else plat[field] = el.value.trim();
    });
    host.querySelectorAll("[data-bot-group]").forEach((el) => {
      const group = next.groups[el.getAttribute("data-bot-group")];
      if (group && !group.botLocked) group.bot = el.value;
    });
    next.groups.bci.bot = "Social Media Manager";
    next.groups.joe.bot = "Social Media Manager";
    return next;
  }

  async function saveSocials(host) {
    state.socials = readSocialsFromDom(host);
    saveJson(LS_SOCIALS, state.socials);
    state.notice = "Saved on this device.";
    try {
      const data = await api("/api/studio/socials", { method: "POST", body: JSON.stringify({ socials: state.socials }) });
      if (data.socials) { state.socials = data.socials; saveJson(LS_SOCIALS, state.socials); }
      state.notice = data.persisted ? "Saved to the studio." : "Saved on this device. Studio sync will retry.";
    } catch {
      state.notice = "Saved on this device.";
    }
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
    const date = host.querySelector("#studio-ops-date").value;
    const time = host.querySelector("#studio-ops-time").value;
    if (!platforms.length) { state.notice = "Select at least one platform."; renderPanel(); return; }
    let scheduledFor = null;
    if (action === "schedule") {
      if (!date || !time) { state.notice = "Pick a schedule date and time."; renderPanel(); return; }
      scheduledFor = new Date(date + "T" + time).toISOString();
    }
    const localPost = {
      id: "local-" + Date.now(),
      status: action === "schedule" ? "scheduled" : "queued",
      action,
      accountGroup,
      accountLabel: (GROUPS.find((g) => g.id === accountGroup) || {}).label,
      platforms,
      caption,
      hashtags,
      clipId,
      clipTitle,
      botName: assignedBot(accountGroup),
      requested_by: founderName(),
      scheduledFor,
      createdAt: new Date().toISOString(),
    };
    state.posts = [localPost, ...(state.posts || [])];
    saveJson(LS_POSTS, state.posts);
    state.notice = action === "schedule" ? "Scheduled. Waiting in the queue." : "Queued. Waiting for the bot — nothing posted automatically.";
    try {
      const data = await api("/api/studio/posts", {
        method: "POST",
        body: JSON.stringify({ action, accountGroup, platforms, caption, hashtags, clipId, clipTitle, scheduledFor }),
      });
      if (Array.isArray(data.posts)) { state.posts = data.posts; saveJson(LS_POSTS, state.posts); }
    } catch { /* local queue remains */ }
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
    const videoView = currentVideoView();
    const show = !state.view && (videoView === "cutting" || videoView === "library");
    if (!show) {
      host.innerHTML = "";
      host.hidden = true;
      return;
    }
    host.hidden = false;
    const clips = ensureClip();
    const thread = state.edits[state.chatClipId] || [];
    const signature = [state.chatOpen ? "1" : "0", state.chatClipId, String(thread.length), clips.map((c) => c.id).join(",")].join("|");
    if (host.dataset.sig === signature && host.innerHTML) return;
    host.dataset.sig = signature;
    host.dataset.chat = "open";
    host.innerHTML = `<div class="panel studio-ops-chat">
      <div class="studio-ops-chat-head">
        <div>
          <h3>Video edit bot</h3>
          <p class="meta">Tell the bot what to change on this video. Example: make the hook punchier, or cut the pause at 0:04.</p>
        </div>
        <div class="row-actions" style="margin:0">
          <select id="studio-ops-chat-clip">${clips.map((c) => `<option value="${escapeAttr(c.id)}" ${c.id === state.chatClipId ? "selected" : ""}>${escapeHtml(c.title)}</option>`).join("")}</select>
          <button type="button" class="ghost" id="studio-ops-chat-toggle">${state.chatOpen ? "Hide chat" : "Open chat"}</button>
        </div>
      </div>
      ${state.chatOpen ? `<div class="studio-ops-thread" id="studio-ops-thread">
        ${thread.length ? thread.map(bubbleHtml).join("") : `<div class="studio-ops-bubble bot">Hi ${escapeHtml(founderName())}. Tell me what to change on ${escapeHtml(state.chatClipTitle)}.<span class="meta">Video edit bot</span></div>`}
      </div>
      <form class="studio-ops-composer" id="studio-ops-composer">
        <textarea id="studio-ops-chat-input" rows="2" placeholder="make the hook punchier"></textarea>
        <button type="button" class="ghost" id="studio-ops-mic">Mic</button>
        <button type="submit" class="amber-btn">Send</button>
      </form>` : ""}
    </div>`;
    bindChat(host);
    const threadEl = host.querySelector("#studio-ops-thread");
    if (threadEl) threadEl.scrollTop = threadEl.scrollHeight;
  }

  function bubbleHtml(msg) {
    const role = msg.role === "founder" ? "founder" : "bot";
    const who = role === "founder" ? (msg.founder || founderName()) : "Video edit bot";
    return `<div class="studio-ops-bubble ${role}">${escapeHtml(msg.message || "")}<span class="meta">${escapeHtml(who)}</span></div>`;
  }

  function bindChat(host) {
    const toggle = host.querySelector("#studio-ops-chat-toggle");
    if (toggle) toggle.addEventListener("click", () => { state.chatOpen = !state.chatOpen; host.dataset.sig = ""; renderChat(); });
    const clip = host.querySelector("#studio-ops-chat-clip");
    if (clip) clip.addEventListener("change", () => {
      state.chatClipId = clip.value;
      state.chatClipTitle = clip.options[clip.selectedIndex].textContent;
      host.dataset.sig = "";
      renderChat();
    });
    const form = host.querySelector("#studio-ops-composer");
    if (form) form.addEventListener("submit", (e) => { e.preventDefault(); void sendEdit(host); });
    const mic = host.querySelector("#studio-ops-mic");
    if (mic) mic.addEventListener("click", () => startMic(host));
  }

  async function sendEdit(host) {
    const input = host.querySelector("#studio-ops-chat-input");
    const message = (input && input.value || "").trim();
    if (!message) return;
    const clipId = state.chatClipId;
    const clipTitle = state.chatClipTitle;
    const thread = state.edits[clipId] ? state.edits[clipId].slice() : [];
    thread.push({ role: "founder", founder: founderName(), message, clipId, clipTitle, createdAt: new Date().toISOString() });
    state.edits[clipId] = thread;
    saveJson(LS_EDITS, state.edits);
    if (input) input.value = "";
    renderChat();
    try {
      const data = await api("/api/studio/video-edits", {
        method: "POST",
        body: JSON.stringify({ clipId, clipTitle, message }),
      });
      if (Array.isArray(data.thread)) {
        state.edits[clipId] = data.thread;
        saveJson(LS_EDITS, state.edits);
      } else {
        thread.push({ role: "bot", message: data.confirmation || "Logged your edit request.", createdAt: new Date().toISOString() });
        state.edits[clipId] = thread;
        saveJson(LS_EDITS, state.edits);
      }
    } catch {
      thread.push({
        role: "bot",
        message: "Logged on this device for " + clipTitle + ". The studio will sync this edit request when the connection is back.",
        createdAt: new Date().toISOString(),
      });
      state.edits[clipId] = thread;
      saveJson(LS_EDITS, state.edits);
    }
    const hostEl = document.getElementById("studio-ops-chat");
    if (hostEl) hostEl.dataset.sig = "";
    renderChat();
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
    rec.onresult = (ev) => {
      const said = ev.results && ev.results[0] && ev.results[0][0] && ev.results[0][0].transcript;
      if (said) input.value = (input.value ? input.value + " " : "") + said;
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
    if (btn.id === NAV_SOCIALS || btn.id === NAV_POST) return;
    if (state.view) setOpsView(null);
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
      const stage = document.querySelector(".stage");
      if (!stage) return;
      if (state.view) stage.classList.add("studio-ops-open");
      else stage.classList.remove("studio-ops-open");
      const panel = document.getElementById("studio-ops-panel");
      const panelFocused = panel && panel.contains(document.activeElement);
      if (state.view) {
        if (!panel || panel.hidden || (panel.dataset.view !== state.view && !panelFocused)) renderPanel();
        else if (panel.parentElement !== stage) stage.appendChild(panel);
      } else if (panel && !panel.hidden) {
        renderPanel();
      }
      const chat = document.getElementById("studio-ops-chat");
      const shouldShowChat = !state.view && (currentVideoView() === "cutting" || currentVideoView() === "library");
      const chatKey = [state.view || "", currentVideoView() || "", state.chatOpen ? "1" : "0", state.chatClipId].join("|");
      const chatFocused = chat && chat.contains(document.activeElement);
      if (!chat || chat.hidden === shouldShowChat || (chatKey !== lastChatKey && !chatFocused)) {
        lastChatKey = chatKey;
        renderChat();
      } else if (chat.parentElement !== stage) {
        stage.appendChild(chat);
      } else {
        lastChatKey = chatKey;
      }
    });
  }

  function boot() {
    document.addEventListener("click", onDocClick, true);
    const obs = new MutationObserver(() => tick());
    obs.observe(document.documentElement, { childList: true, subtree: true });
    tick();
    const hydrateWhenReady = () => {
      if (!document.querySelector(".studio")) return;
      void hydrate().then(() => tick());
    };
    let hydrated = false;
    const tryHydrate = () => {
      if (hydrated || !document.querySelector(".studio")) return;
      hydrated = true;
      void hydrate().then(() => tick());
    };
    tryHydrate();
    const readyObs = new MutationObserver(() => tryHydrate());
    readyObs.observe(document.documentElement, { childList: true, subtree: true });
    window.BCIStudioOps = { state, setOpsView, hydrate, tick };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
