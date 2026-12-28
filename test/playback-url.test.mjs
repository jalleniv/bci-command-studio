import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import worker, {
  applyFreshEditPlaybackUrls,
  clipPlaybackPath,
  collectEditPlaybackPaths,
  resolvePlaybackUrl,
  storagePathFromMediaUrl,
} from "../index.js";

const SUPABASE = "https://xtjrnvdedaltwbbvqidr.supabase.co";
const BRIDGE = "https://xtjrnvdedaltwbbvqidr.supabase.co/functions/v1/command-bot-bridge";
const EXPIRED_TOKEN = "expired-token";
const FRESH_TOKEN = "fresh-token";

const CLIP = {
  id: "up-1798424108740-b2c40c",
  title: "Shop walkthrough",
  mime: "video/mp4",
  status: "finished",
  storage_path: "raw/up-1798424108740-b2c40c.mp4",
  render_path: "renders/up-1798424108740-b2c40c.mp4",
};

const EXPIRED_URL = `${SUPABASE}/storage/v1/object/sign/command-clips/renders/up-1798424108740-b2c40c.mp4?token=${EXPIRED_TOKEN}`;
const FRESH_URL = `${SUPABASE}/storage/v1/object/sign/command-clips/renders/up-1798424108740-b2c40c.mp4?token=${FRESH_TOKEN}`;

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function expiredEdits() {
  return {
    "general-new-video": [
      {
        id: "edit-bot-1",
        role: "bot",
        message: "Here's the finished video.",
        videoClipId: CLIP.id,
        videoUrl: EXPIRED_URL,
        editedUrl: EXPIRED_URL,
      },
    ],
  };
}

function makeHarness() {
  const originalFetch = globalThis.fetch;
  let studioState = {
    socials: { groups: {} },
    posts: [],
    edits: expiredEdits(),
  };
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    const method = String(init.method || "GET").toUpperCase();
    if (url.startsWith(`${BRIDGE}/api/bot/jobs`)) return jsonResponse({ jobs: [] });
    if (url.includes("/rest/v1/command_clips")) {
      const id = new URL(url).searchParams.get("id")?.replace(/^eq\./, "");
      return jsonResponse(id ? [CLIP].filter((clip) => clip.id === id) : [CLIP]);
    }
    if (url.includes("/storage/v1/object/sign/")) {
      const body = init.body ? JSON.parse(String(init.body)) : {};
      const paths = body.paths || [];
      return jsonResponse(paths.map((path) => ({
        path,
        signedURL: `/object/sign/command-clips/${path}?token=${FRESH_TOKEN}`,
      })));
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
    if (url.includes("/auth/v1/user")) {
      return jsonResponse({ id: "user-1", email: "jalleniv15@gmail.com" });
    }
    if (url.includes("/rest/v1/founders")) return jsonResponse([{ email: "jalleniv15@gmail.com" }]);
    if (url.includes("/rest/v1/command_bot_connections")) {
      return jsonResponse([{
        id: "default",
        bot_name: "Joe's Grok Bot",
        webhook_url: "",
        callback_token: "test-callback-token",
        enabled: true,
      }]);
    }
    if (url.includes("/rest/v1/command_bot_jobs")) return jsonResponse([]);
    if (url.startsWith(SUPABASE)) return jsonResponse([]);
    return originalFetch(input, init);
  };
  return {
    restore() { globalThis.fetch = originalFetch; },
    getStudioState() { return studioState; },
  };
}

describe("playback URL helpers", () => {
  it("extracts the storage path from expired Supabase signed URLs", () => {
    assert.equal(
      storagePathFromMediaUrl(EXPIRED_URL),
      "renders/up-1798424108740-b2c40c.mp4",
    );
    assert.equal(
      storagePathFromMediaUrl(`${SUPABASE}/storage/v1/object/authenticated/command-clips/raw/up-1.mov?download=1`),
      "raw/up-1.mov",
    );
    assert.equal(storagePathFromMediaUrl("/api/clips/up-1/file"), "");
  });

  it("prefers a clip render path and rewrites expired chat URLs", () => {
    assert.equal(clipPlaybackPath(CLIP, true), CLIP.render_path);
    assert.equal(clipPlaybackPath(CLIP, false), CLIP.storage_path);
    const edits = expiredEdits();
    const paths = collectEditPlaybackPaths(edits, [CLIP]);
    assert.ok(paths.includes(CLIP.render_path));
    const signed = new Map([[CLIP.render_path, FRESH_URL]]);
    const next = applyFreshEditPlaybackUrls(edits, signed, [CLIP]);
    assert.equal(next["general-new-video"][0].videoUrl, FRESH_URL);
    assert.equal(next["general-new-video"][0].editedUrl, FRESH_URL);
    assert.equal(edits["general-new-video"][0].videoUrl, EXPIRED_URL);
  });
});

describe("playback URL worker routes", () => {
  let harness;
  beforeEach(() => { harness = makeHarness(); });
  afterEach(() => { harness.restore(); });

  it("re-signs expired stored URLs on GET /api/bot/edits", async () => {
    const response = await worker.fetch(
      new Request("https://command.bcicapital.io/api/bot/edits?clipId=general-new-video", {
        headers: { "X-Studio-Bot-Token": "test-callback-token" },
      }),
      { SUPABASE_SERVICE_ROLE_KEY: "service-test-key" },
      { waitUntil() {} },
    );
    const payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(payload.thread[0].videoUrl, FRESH_URL);
    assert.equal(payload.edits["general-new-video"][0].editedUrl, FRESH_URL);
    assert.equal(harness.getStudioState().edits["general-new-video"][0].videoUrl, EXPIRED_URL);
  });

  it("resolves a fresh playback URL from clipId or an expired stored URL", async () => {
    const fromClip = await resolvePlaybackUrl("founder-test-token", {
      clipId: CLIP.id,
      mediaUrl: EXPIRED_URL,
      variant: "rendered",
    });
    assert.equal(fromClip.ok, true);
    assert.equal(fromClip.url, FRESH_URL);

    const fromExpired = await resolvePlaybackUrl("founder-test-token", {
      clipId: "",
      mediaUrl: EXPIRED_URL,
      variant: "rendered",
    });
    assert.equal(fromExpired.ok, true);
    assert.equal(fromExpired.url, FRESH_URL);

    const missing = await resolvePlaybackUrl("founder-test-token", {
      clipId: "",
      mediaUrl: "",
    });
    assert.equal(missing.ok, false);
    assert.equal(missing.status, 404);
  });

  it("returns a fresh founder playback URL from GET /api/playback-url", async () => {
    const response = await worker.fetch(
      new Request(`https://command.bcicapital.io/api/playback-url?clipId=${encodeURIComponent(CLIP.id)}&url=${encodeURIComponent(EXPIRED_URL)}`, {
        headers: { Authorization: "Bearer aaa.bbb.ccc" },
      }),
      {},
      { waitUntil() {} },
    );
    const payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(payload.url, FRESH_URL);
    assert.equal(payload.clipId, CLIP.id);
  });
});
