import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import worker, {
  extractRawSourceLinks,
  isVaultOnlyClip,
  rawVaultClipsFromRows,
  visibleLibraryClips,
  writeStudioEdit,
} from "../index.js";

const SUPABASE = "https://xtjrnvdedaltwbbvqidr.supabase.co";
const BRIDGE = "https://xtjrnvdedaltwbbvqidr.supabase.co/functions/v1/command-bot-bridge";
const WEBHOOK = "https://hooks.example.test/grok-bot";

const LIBRARY_CLIP = {
  id: "up-shop-1",
  title: "Shop floor raw",
  filename: "IMG_2048.MOV",
  caption: "Shop floor raw",
  folder: "Shop B-Roll",
  status: "raw",
  mime: "video/quicktime",
  storage_path: "raw/up-shop-1.mov",
  render_path: null,
  tags: [],
  sample: false,
  created_at: "2026-12-27T12:00:00.000Z",
};

const ARCHIVED_RAW = {
  id: "up-archived-1",
  title: "Archived shop take",
  filename: "IMG_1999.MOV",
  caption: "Archived shop take",
  folder: "Shop B-Roll",
  status: "archived",
  mime: "video/quicktime",
  storage_path: "raw/up-archived-1.mov",
  render_path: "renders/up-archived-1.mp4",
  tags: [],
  sample: false,
  created_at: "2026-12-26T12:00:00.000Z",
};

const VAULT_ONLY = {
  id: "rv-vault-1",
  title: "Vault only source take",
  filename: "dropbox-source.mp4",
  caption: "Vault only source take",
  folder: "Shop B-Roll",
  status: "raw_vault",
  mime: "video/mp4",
  storage_path: "raw/rv-vault-1.mp4",
  render_path: null,
  tags: ["raw-vault"],
  sample: false,
  created_at: "2026-12-28T12:00:00.000Z",
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function makeHarness(initialClips = [LIBRARY_CLIP, ARCHIVED_RAW, VAULT_ONLY]) {
  const clips = initialClips.map((clip) => ({ ...clip, tags: Array.isArray(clip.tags) ? clip.tags.slice() : [] }));
  const webhookCalls = [];
  const waitUntilJobs = [];
  let studioState = { socials: { groups: {} }, posts: [], edits: {}, visuals: {} };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    const method = String(init.method || "GET").toUpperCase();
    if (url.startsWith(WEBHOOK)) {
      webhookCalls.push({ url, body: init.body ? JSON.parse(String(init.body)) : null });
      return jsonResponse({ ok: true });
    }
    if (url.startsWith(`${BRIDGE}/api/bot/jobs`)) return jsonResponse({ jobs: [] });
    if (url.includes("/auth/v1/user")) {
      return jsonResponse({ email: "jalleniv15@gmail.com", id: "founder-1" });
    }
    if (url.includes("/rest/v1/founders")) return jsonResponse([{ email: "jalleniv15@gmail.com" }]);
    if (url.includes("/rest/v1/command_bot_connections")) {
      return jsonResponse([{
        id: "default",
        bot_name: "Joe's Grok Bot",
        webhook_url: WEBHOOK,
        sender_key: "",
        callback_token: "test-callback-token",
        studio_base_url: "https://command.bcicapital.io",
        enabled: true,
        auto_process: true,
      }]);
    }
    if (url.includes("/rest/v1/command_bot_jobs")) {
      if (method === "GET") return jsonResponse([]);
      const body = init.body ? JSON.parse(String(init.body)) : {};
      return jsonResponse(Array.isArray(body) ? body : [body || { id: "job-test" }]);
    }
    if (url.includes("/rest/v1/command_studio_ops")) {
      if (method === "GET") return jsonResponse([{ id: "default", payload: studioState }]);
      const body = init.body ? JSON.parse(String(init.body)) : null;
      if (body?.payload) studioState = body.payload;
      return jsonResponse([{ id: "default", payload: studioState }]);
    }
    if (url.includes("/storage/v1/object/authenticated/") || url.includes("/storage/v1/object/command-clips/studio/ops-state.json")) {
      if (method === "GET") return jsonResponse(studioState);
      const body = init.body ? JSON.parse(String(init.body)) : null;
      if (body && typeof body === "object") studioState = body;
      return jsonResponse({ ok: true });
    }
    if (url.includes("/rest/v1/command_clips")) {
      const id = new URL(url).searchParams.get("id")?.replace(/^eq\./, "");
      if (method === "POST") {
        const body = init.body ? JSON.parse(String(init.body)) : {};
        clips.push(body);
        return jsonResponse([body]);
      }
      if (method === "PATCH" && id) {
        const body = init.body ? JSON.parse(String(init.body)) : {};
        const idx = clips.findIndex((clip) => clip.id === id);
        if (idx >= 0) clips[idx] = { ...clips[idx], ...body };
        return jsonResponse(idx >= 0 ? [clips[idx]] : []);
      }
      return jsonResponse(id ? clips.filter((clip) => clip.id === id) : clips);
    }
    if (url.includes("/storage/v1/object/sign/")) {
      const body = init.body ? JSON.parse(String(init.body)) : {};
      const paths = body.paths || [];
      return jsonResponse(paths.map((path) => ({ path, signedURL: `/object/sign/command-clips/${path}?token=test` })));
    }
    if (url.includes("/storage/v1/object/command-clips/")) return jsonResponse({ ok: true });
    if (url.startsWith(SUPABASE)) return jsonResponse([]);
    return originalFetch(input, init);
  };
  return {
    clips,
    webhookCalls,
    waitUntilJobs,
    ctx: {
      waitUntil(promise) {
        waitUntilJobs.push(Promise.resolve(promise));
      },
    },
    env: {
      SUPABASE_SERVICE_ROLE_KEY: "service-test-key",
      AI: {
        async run() {
          return { response: "Here are the unscored clips I can see." };
        },
      },
    },
    restore() { globalThis.fetch = originalFetch; },
  };
}

async function getWorkspace() {
  const response = await worker.fetch(
    new Request("https://command.bcicapital.io/api/workspace", {
      headers: { authorization: "Bearer aaa.bbb.ccc" },
    }),
    {},
    { waitUntil() {} },
  );
  return { response, payload: await response.json() };
}

describe("raw vault helpers", () => {
  it("keeps archived and vault-only raws in the vault list and out of the library", () => {
    const rows = [LIBRARY_CLIP, ARCHIVED_RAW, VAULT_ONLY];
    assert.deepEqual(visibleLibraryClips(rows).map((clip) => clip.id), ["up-shop-1"]);
    assert.deepEqual(rawVaultClipsFromRows(rows).map((clip) => clip.id), ["up-shop-1", "up-archived-1", "rv-vault-1"]);
    assert.equal(isVaultOnlyClip(VAULT_ONLY), true);
    assert.equal(isVaultOnlyClip(LIBRARY_CLIP), false);
  });

  it("extracts Dropbox and https video links from chat text", () => {
    assert.deepEqual(
      extractRawSourceLinks("Edit this https://www.dropbox.com/s/abc/shop.mov?dl=0 and https://cdn.example.test/raw.mp4 please"),
      ["https://www.dropbox.com/s/abc/shop.mov?dl=0", "https://cdn.example.test/raw.mp4"],
    );
    assert.deepEqual(extractRawSourceLinks("See https://bcicapital.io for more"), []);
  });
});

describe("raw vault workspace payload", () => {
  let harness;
  beforeEach(() => { harness = makeHarness(); });
  afterEach(() => { harness.restore(); });

  it("returns archived raws in rawVault and keeps them out of library clips", async () => {
    const { response, payload } = await getWorkspace();
    assert.equal(response.status, 200);
    assert.deepEqual(payload.clips.map((clip) => clip.id), ["up-shop-1"]);
    assert.equal(payload.clips.some((clip) => clip.id === "up-archived-1"), false);
    assert.equal(payload.clips.some((clip) => clip.id === "rv-vault-1"), false);
    assert.equal(payload.rawVault.some((clip) => clip.id === "up-archived-1"), true);
    assert.equal(payload.rawVault.some((clip) => clip.id === "rv-vault-1"), true);
    assert.match(payload.rawVault.find((clip) => clip.id === "up-archived-1")?.raw_url || "", /raw\/up-archived-1\.mov/);
  });
});

describe("bot raw vault upload", () => {
  let harness;
  beforeEach(() => { harness = makeHarness([LIBRARY_CLIP]); });
  afterEach(() => { harness.restore(); });

  it("returns 401 without a bot token", async () => {
    const response = await worker.fetch(
      new Request("https://command.bcicapital.io/api/bot/raw-vault", { method: "POST" }),
      harness.env,
      { waitUntil() {} },
    );
    assert.equal(response.status, 401);
  });

  it("returns 400 without a file", async () => {
    const form = new FormData();
    form.set("title", "Missing file");
    const response = await worker.fetch(
      new Request("https://command.bcicapital.io/api/bot/raw-vault", {
        method: "POST",
        headers: { "X-Studio-Bot-Token": "test-callback-token" },
        body: form,
      }),
      harness.env,
      { waitUntil() {} },
    );
    assert.equal(response.status, 400);
  });

  it("stores a vault-only clip and keeps it out of library and score lookup", async () => {
    const form = new FormData();
    form.set("file", new File([new Uint8Array([0, 1, 2, 3])], "dropbox-source.mp4", { type: "video/mp4" }));
    form.set("title", "Vault only source take");
    form.set("filename", "dropbox-source.mp4");
    form.set("source", "https://www.dropbox.com/s/abc/dropbox-source.mp4");
    form.set("createdBy", "Joe Allen IV");
    const upload = await worker.fetch(
      new Request("https://command.bcicapital.io/api/bot/raw-vault", {
        method: "POST",
        headers: { "X-Studio-Bot-Token": "test-callback-token" },
        body: form,
      }),
      harness.env,
      { waitUntil() {} },
    );
    const uploaded = await upload.json();
    assert.equal(upload.status, 200);
    assert.match(uploaded.id, /^rv-/);
    const stored = harness.clips.find((clip) => clip.id === uploaded.id);
    assert.equal(stored.status, "raw_vault");
    assert.equal(stored.storage_path.startsWith("raw/"), true);
    assert.equal((stored.tags || []).includes("raw-vault"), true);

    const { payload } = await getWorkspace();
    assert.equal(payload.clips.some((clip) => clip.id === uploaded.id), false);
    assert.equal(payload.rawVault.some((clip) => clip.id === uploaded.id), true);

    const chat = await writeStudioEdit(
      "founder-test-token",
      { actor: "Joe Allen IV", displayName: "Joe Allen IV", email: "jalleniv15@gmail.com" },
      new Request("https://command.bcicapital.io/api/studio/edits", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          clipId: "general-new-video",
          clipTitle: "General / New Video",
          message: "show me unscored clips",
        }),
      }),
      harness.env,
      harness.ctx,
    );
    const chatPayload = await chat.json();
    assert.match(chatPayload.reply.message, /Shop floor raw/);
    assert.doesNotMatch(chatPayload.reply.message, /Vault only source take/);
  });
});

describe("chat dropbox raw vault pending", () => {
  let harness;
  beforeEach(() => { harness = makeHarness([LIBRARY_CLIP]); });
  afterEach(() => { harness.restore(); });

  it("records pasted Dropbox links as pending raw vault entries on the edit job", async () => {
    const request = new Request("https://command.bcicapital.io/api/studio/edits", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        clipId: "general-new-video",
        clipTitle: "General / New Video",
        message: "Edit this https://www.dropbox.com/s/abc/shop.mov?dl=0",
      }),
    });
    const response = await writeStudioEdit(
      "founder-test-token",
      { actor: "Joe Allen IV", displayName: "Joe Allen IV", email: "jalleniv15@gmail.com" },
      request,
      harness.env,
      harness.ctx,
    );
    const payload = await response.json();
    assert.equal(payload.videoWork, true);
    await Promise.all(harness.waitUntilJobs);
    assert.equal(harness.webhookCalls.length, 1);
    const event = harness.webhookCalls[0].body;
    assert.equal(event.event, "clip.edit_request");
    assert.deepEqual(event.metadata.rawVaultPending, [{
      source: "https://www.dropbox.com/s/abc/shop.mov?dl=0",
      status: "pending",
    }]);
    assert.match(event.metadata.rawVaultUpload, /\/api\/bot\/raw-vault$/);
  });
});
