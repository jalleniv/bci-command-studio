import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import worker from "../index.js";

const SUPABASE = "https://xtjrnvdedaltwbbvqidr.supabase.co";
const BRIDGE = "https://xtjrnvdedaltwbbvqidr.supabase.co/functions/v1/command-bot-bridge";

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function makeHarness() {
  const clips = [];
  let studioState = { socials: { groups: {} }, posts: [], edits: { "general-new-video": [] } };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    const method = String(init.method || "GET").toUpperCase();
    if (url.startsWith(`${BRIDGE}/api/bot/jobs`)) return jsonResponse({ jobs: [] });
    if (url.includes("/rest/v1/command_clips")) {
      if (method === "GET") {
        const id = new URL(url).searchParams.get("id")?.replace(/^eq\./, "");
        return jsonResponse(id ? clips.filter((clip) => clip.id === id) : clips);
      }
      const body = init.body ? JSON.parse(String(init.body)) : null;
      if (method === "POST" && body) {
        clips.push(body);
        return jsonResponse([body]);
      }
      if (method === "PATCH" && body) {
        const id = new URL(url).searchParams.get("id")?.replace(/^eq\./, "");
        const idx = clips.findIndex((clip) => clip.id === id);
        if (idx >= 0) clips[idx] = { ...clips[idx], ...body };
        return jsonResponse(idx >= 0 ? [clips[idx]] : []);
      }
    }
    if (url.includes("/storage/v1/object/sign/")) {
      const body = init.body ? JSON.parse(String(init.body)) : {};
      const paths = body.paths || [];
      return jsonResponse(paths.map((path) => ({ path, signedURL: `/object/sign/command-clips/${path}?token=test` })));
    }
    if (url.includes("/storage/v1/object/command-clips/")) return jsonResponse({ ok: true });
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
    if (url.startsWith(SUPABASE)) return jsonResponse([]);
    return originalFetch(input, init);
  };
  return {
    clips,
    getStudioState: () => studioState,
    restore() { globalThis.fetch = originalFetch; },
  };
}

describe("bot clip render for general-new-video", () => {
  let harness;
  beforeEach(() => { harness = makeHarness(); });
  afterEach(() => { harness.restore(); });

  it("creates a finished library clip and chat video card without hanging", async () => {
    const form = new FormData();
    form.set("file", new File([new Uint8Array(1460000)], "dog-laughing.mp4", { type: "video/mp4" }));
    form.set("jobId", "job-dog-1");
    form.set("title", "Dog laughing");
    const started = Date.now();
    const response = await worker.fetch(
      new Request("https://command.bcicapital.io/api/bot/clips/general-new-video/render", {
        method: "POST",
        headers: { "X-Studio-Bot-Token": "test-callback-token" },
        body: form,
      }),
      { SUPABASE_SERVICE_ROLE_KEY: "service-test-key" },
      { waitUntil() {} },
    );
    const payload = await response.json();
    const latencyMs = Date.now() - started;
    assert.equal(response.status, 200);
    assert.equal(payload.ok, true);
    assert.match(payload.clipId, /^gen-/);
    assert.notEqual(payload.clipId, "general-new-video");
    assert.match(payload.videoUrl, /renders\//);
    assert.equal(harness.clips.length, 1);
    assert.equal(harness.clips[0].id, payload.clipId);
    assert.equal(harness.clips[0].status, "finished");
    assert.equal(harness.clips[0].title, "Dog laughing");
    const thread = harness.getStudioState().edits["general-new-video"] || [];
    assert.equal(thread.at(-1).videoClipId, payload.clipId);
    assert.equal(thread.at(-1).videoUrl, payload.videoUrl);
    assert.ok(latencyMs < 2000, `render latency ${latencyMs}ms`);
  });
});
