import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import worker from "../index.js";

const SUPABASE = "https://xtjrnvdedaltwbbvqidr.supabase.co";

const CLIP = {
  id: "clip-shop-1",
  title: "Shop walkthrough",
  caption: "Original shop caption from Command Studio.",
  folder: "Shop B-Roll",
  status: "finished",
  mime: "video/mp4",
  storage_path: "raw/clip-shop-1.mp4",
  render_path: "renders/clip-shop-1.mp4",
  transcript: [],
  cut_ids: [],
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function makeHarness() {
  const originalFetch = globalThis.fetch;
  let clips = [{ ...CLIP }];
  const patches = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    const method = String(init.method || "GET").toUpperCase();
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
    if (url.includes("/rest/v1/command_clips")) {
      const id = new URL(url).searchParams.get("id")?.replace(/^eq\./, "");
      if (method === "PATCH") {
        const body = init.body ? JSON.parse(String(init.body)) : {};
        patches.push({ id, body });
        clips = clips.map((clip) => (clip.id === id ? { ...clip, ...body } : clip));
        return jsonResponse(clips.filter((clip) => clip.id === id));
      }
      return jsonResponse(id ? clips.filter((clip) => clip.id === id) : clips);
    }
    if (url.includes("/storage/v1/object/sign/")) {
      const body = init.body ? JSON.parse(String(init.body)) : {};
      const paths = body.paths || [];
      return jsonResponse(paths.map((path) => ({
        path,
        signedURL: `/object/sign/command-clips/${path}?token=fresh`,
      })));
    }
    if (url.startsWith(SUPABASE)) return jsonResponse([]);
    return originalFetch(input, init);
  };
  return {
    patches,
    getClip: () => clips[0],
    restore() { globalThis.fetch = originalFetch; },
  };
}

describe("clip caption save", () => {
  let harness;
  beforeEach(() => { harness = makeHarness(); });
  afterEach(() => { harness.restore(); });

  it("PATCHes only the caption and returns it on the workspace clip", async () => {
    const response = await worker.fetch(
      new Request("https://command.bcicapital.io/api/clips", {
        method: "POST",
        headers: {
          authorization: "Bearer aaa.bbb.ccc",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          action: "caption",
          id: CLIP.id,
          caption: "Brand new founder caption for the shop walkthrough.",
        }),
      }),
      {},
      { waitUntil() {} },
    );
    const payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(harness.patches.length, 1);
    assert.equal(harness.patches[0].body.caption, "Brand new founder caption for the shop walkthrough.");
    assert.equal(harness.patches[0].body.status, undefined);
    assert.equal(harness.getClip().caption, "Brand new founder caption for the shop walkthrough.");
    assert.equal(harness.getClip().status, "finished");
    const saved = (payload.clips || []).find((clip) => clip.id === CLIP.id);
    assert.equal(saved.caption, "Brand new founder caption for the shop walkthrough.");
  });
});
