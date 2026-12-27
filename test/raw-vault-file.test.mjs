import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import worker from "../index.js";

const SUPABASE = "https://xtjrnvdedaltwbbvqidr.supabase.co";
const BRIDGE = "https://xtjrnvdedaltwbbvqidr.supabase.co/functions/v1/command-bot-bridge";

const CLIP = {
  id: "up-raw-1",
  title: "Shop floor raw",
  filename: "IMG_2048.MOV",
  mime: "video/quicktime",
  storage_path: "raw/up-raw-1.mov",
  render_path: "renders/up-raw-1.mp4",
  thumb_path: "thumbs/up-raw-1.jpg",
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function makeHarness() {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    const method = String(init.method || "GET").toUpperCase();
    if (url.startsWith(`${BRIDGE}/api/bot/jobs`)) return jsonResponse({ jobs: [] });
    if (url.includes("/auth/v1/user")) {
      return jsonResponse({ email: "jalleniv15@gmail.com", id: "founder-1" });
    }
    if (url.includes("/rest/v1/founders")) return jsonResponse([{ email: "jalleniv15@gmail.com" }]);
    if (url.includes("/rest/v1/command_clips")) {
      const id = new URL(url).searchParams.get("id")?.replace(/^eq\./, "");
      return jsonResponse(!id || id === CLIP.id ? [CLIP] : []);
    }
    if (url.includes("/storage/v1/object/sign/")) {
      const body = init.body ? JSON.parse(String(init.body)) : {};
      const paths = body.paths || (body.path ? [body.path] : []);
      if (paths.length) {
        return jsonResponse(paths.map((path) => ({ path, signedURL: `/object/sign/command-clips/${path}?token=test` })));
      }
      const match = url.match(/\/object\/sign\/command-clips\/(.+)$/);
      const path = match ? decodeURIComponent(match[1].split("?")[0]) : "raw/unknown";
      return jsonResponse({ signedURL: `/object/sign/command-clips/${path}?token=test` });
    }
    if (url.startsWith(SUPABASE)) return jsonResponse([]);
    return originalFetch(input, init);
  };
  return {
    restore() { globalThis.fetch = originalFetch; },
  };
}

describe("raw original file routes", () => {
  let harness;
  beforeEach(() => { harness = makeHarness(); });
  afterEach(() => { harness.restore(); });

  it("serves storage_path from /api/clips/:id/file?variant=raw", async () => {
    const response = await worker.fetch(
      new Request("https://command.bcicapital.io/api/clips/up-raw-1/file?variant=raw", {
        headers: { authorization: "Bearer aaa.bbb.ccc" },
      }),
      {},
      { waitUntil() {} },
    );
    assert.equal(response.status, 302);
    assert.match(response.headers.get("location") || "", /raw\/up-raw-1\.mov/);
    assert.doesNotMatch(response.headers.get("location") || "", /renders\//);
  });

  it("serves storage_path from /api/bot/clips/:id/file?variant=raw", async () => {
    const response = await worker.fetch(
      new Request("https://command.bcicapital.io/api/bot/clips/up-raw-1/file?variant=raw", {
        headers: { "X-Studio-Bot-Token": "test-callback-token" },
      }),
      { SUPABASE_SERVICE_ROLE_KEY: "service-test-key" },
      { waitUntil() {} },
    );
    assert.equal(response.status, 302);
    assert.match(response.headers.get("location") || "", /raw\/up-raw-1\.mov/);
    assert.doesNotMatch(response.headers.get("location") || "", /renders\//);
  });

  it("serves storage_path from /api/playback-url?variant=raw", async () => {
    const response = await worker.fetch(
      new Request("https://command.bcicapital.io/api/playback-url?clipId=up-raw-1&variant=raw", {
        headers: { authorization: "Bearer aaa.bbb.ccc" },
      }),
      {},
      { waitUntil() {} },
    );
    const payload = await response.json();
    assert.equal(response.status, 200);
    assert.match(payload.url || "", /raw\/up-raw-1\.mov/);
    assert.doesNotMatch(payload.url || "", /renders\//);
    assert.equal(payload.path, "raw/up-raw-1.mov");
  });

  it("accepts an m4a upload-url request with an empty browser MIME", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (input, init = {}) => {
      const url = String(input);
      if (url.includes("/storage/v1/object/upload/sign/")) {
        return jsonResponse({ url: "/object/upload/sign/command-clips/raw/up-audio.m4a?token=abc" });
      }
      return originalFetch(input, init);
    };
    const response = await worker.fetch(
      new Request("https://command.bcicapital.io/api/clips/upload-url", {
        method: "POST",
        headers: {
          authorization: "Bearer aaa.bbb.ccc",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          filename: "founder-note.m4a",
          mime: "",
          sizeBytes: 2048,
          folder: "Founders On-Camera",
          title: "Founder note",
        }),
      }),
      {},
      { waitUntil() {} },
    );
    const payload = await response.json();
    assert.equal(response.status, 200);
    assert.match(payload.storagePath, /\.m4a$/);
    globalThis.fetch = originalFetch;
    harness = makeHarness();
  });
});
