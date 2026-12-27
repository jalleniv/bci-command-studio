import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  matchLibraryClipByRef,
  mimeFromUpload,
  signedUploadUrlFromPayload,
  writeStudioEdit,
  clipFileTarget,
  botClipFileTarget,
} from "../index.js";

const SUPABASE = "https://xtjrnvdedaltwbbvqidr.supabase.co";
const WEBHOOK = "https://hooks.example.test/grok-bot";

const LIBRARY = [
  {
    id: "up-shop-1",
    title: "Shop floor raw",
    filename: "IMG_2048.MOV",
    caption: "Shop floor raw",
    folder: "Shop B-Roll",
    status: "raw",
    mime: "video/quicktime",
    storage_path: "raw/up-shop-1.mov",
    render_path: null,
    created_at: "2026-12-27T12:00:00.000Z",
  },
];

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function makeHarness() {
  const webhookCalls = [];
  const waitUntilJobs = [];
  let studioState = {
    socials: { groups: {} },
    posts: [],
    edits: {},
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    const method = String(init.method || "GET").toUpperCase();
    const body = init.body ? JSON.parse(String(init.body)) : null;
    if (url.startsWith(WEBHOOK)) {
      webhookCalls.push({ url, body, at: Date.now() });
      return jsonResponse({ ok: true });
    }
    if (url.includes("/rest/v1/command_studio_ops")) {
      if (method === "GET") return jsonResponse([{ id: "default", payload: studioState }]);
      if (body?.payload) studioState = body.payload;
      return jsonResponse(method === "PATCH" ? [{ id: "default", payload: studioState }] : []);
    }
    if (url.includes("/storage/v1/object/authenticated/") || url.includes("/storage/v1/object/command-clips/studio/ops-state.json")) {
      if (method === "GET") return jsonResponse(studioState);
      if (body && typeof body === "object") studioState = body;
      return jsonResponse({ ok: true });
    }
    if (url.includes("/rest/v1/command_clips")) return jsonResponse(LIBRARY);
    if (url.includes("/storage/v1/object/sign/")) {
      const paths = body?.paths || [];
      return jsonResponse(paths.map((path) => ({ path, signedURL: `/object/sign/command-clips/${path}?token=test` })));
    }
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
      return jsonResponse(Array.isArray(body) ? body : [body || { id: "job-test" }]);
    }
    if (url.includes("/rest/v1/command_outcomes")) return jsonResponse([{ id: "out-test" }]);
    if (url.startsWith(SUPABASE)) return jsonResponse([]);
    return originalFetch(input, init);
  };
  return {
    webhookCalls,
    waitUntilJobs,
    ctx: {
      waitUntil(promise) {
        waitUntilJobs.push(Promise.resolve(promise));
      },
    },
    env: {
      AI: {
        async run() {
          return { response: "On it. The 11 marketing bots are working on that now." };
        },
      },
    },
    restore() {
      globalThis.fetch = originalFetch;
    },
    getStudioState() {
      return studioState;
    },
  };
}

describe("raw clip helpers", () => {
  it("infers iPhone MOV and empty MIME types from the filename", () => {
    assert.equal(mimeFromUpload("", "IMG_2048.MOV"), "video/quicktime");
    assert.equal(mimeFromUpload("application/octet-stream", "clip.mp4"), "video/mp4");
    assert.equal(mimeFromUpload("video/quicktime", "clip.mov"), "video/quicktime");
  });

  it("infers raw audio MIME types from empty browser MIME or filename", () => {
    assert.equal(mimeFromUpload("", "voice.m4a"), "audio/mp4");
    assert.equal(mimeFromUpload("audio/x-m4a", "voice.m4a"), "audio/mp4");
    assert.equal(mimeFromUpload("application/octet-stream", "take.mp3"), "audio/mpeg");
    assert.equal(mimeFromUpload("audio/mp3", "take.mp3"), "audio/mpeg");
    assert.equal(mimeFromUpload("", "room.wav"), "audio/wav");
    assert.equal(mimeFromUpload("audio/x-wav", "room.wav"), "audio/wav");
    assert.equal(mimeFromUpload("audio/aac", "sting.aac"), "audio/aac");
    assert.equal(mimeFromUpload("", "bed.ogg"), "audio/ogg");
    assert.equal(mimeFromUpload("audio/webm", "note.webm"), "audio/webm");
    assert.equal(mimeFromUpload("", "master.flac"), "audio/flac");
    assert.equal(mimeFromUpload("video/mp4", "voice.m4a"), "audio/mp4");
  });

  it("serves storage_path for variant=raw even after a render exists", () => {
    const clip = {
      id: "up-shop-1",
      storage_path: "raw/up-shop-1.mov",
      render_path: "renders/up-shop-1.mp4",
      thumb_path: "thumbs/up-shop-1.jpg",
    };
    assert.equal(clipFileTarget(clip, "file", "raw"), "raw/up-shop-1.mov");
    assert.equal(clipFileTarget(clip, "file", null), "raw/up-shop-1.mov");
    assert.equal(clipFileTarget(clip, "file", "rendered"), "renders/up-shop-1.mp4");
    assert.equal(botClipFileTarget(clip, "raw"), "raw/up-shop-1.mov");
    assert.equal(botClipFileTarget(clip, "rendered"), "renders/up-shop-1.mp4");
    assert.equal(botClipFileTarget(clip, null), "renders/up-shop-1.mp4");
  });

  it("keeps photo uploads as images when the browser MIME is empty or defaulted to MP4", () => {
    assert.equal(mimeFromUpload("", "shot.PNG"), "image/png");
    assert.equal(mimeFromUpload("image/jpg", "photo.jpg"), "image/jpeg");
    assert.equal(mimeFromUpload("video/mp4", "photo.jpg"), "image/jpeg");
    assert.equal(mimeFromUpload("image/gif", "loop.gif"), "image/gif");
    assert.equal(mimeFromUpload("", "loop.gif"), "image/gif");
  });

  it("builds a full Supabase signed upload URL from relative payloads", () => {
    assert.equal(
      signedUploadUrlFromPayload({ url: "/object/upload/sign/command-clips/raw/up-1.mov?token=abc" }),
      `${SUPABASE}/storage/v1/object/upload/sign/command-clips/raw/up-1.mov?token=abc`,
    );
    assert.equal(
      signedUploadUrlFromPayload({ signedUrl: "https://cdn.example.test/upload" }),
      "https://cdn.example.test/upload",
    );
  });

  it("matches a library clip by real id, title, or old title slug", () => {
    assert.equal(matchLibraryClipByRef(LIBRARY, "up-shop-1", "Shop floor raw")?.id, "up-shop-1");
    assert.equal(matchLibraryClipByRef(LIBRARY, "shop-floor-raw", "Shop floor raw")?.id, "up-shop-1");
    assert.equal(matchLibraryClipByRef(LIBRARY, "missing", "Shop floor raw")?.filename, "IMG_2048.MOV");
  });
});

describe("raw clip webhook payload", () => {
  let harness;
  beforeEach(() => { harness = makeHarness(); });
  afterEach(() => { harness.restore(); });

  it("sends clipId, download URL, filename, founder, and prompt for a raw upload", async () => {
    const request = new Request("https://command.bcicapital.io/api/studio/edits", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        clipId: "shop-floor-raw",
        clipTitle: "Shop floor raw",
        message: "Uploaded raw video: IMG_2048.MOV",
        rawUpload: true,
        filename: "IMG_2048.MOV",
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
    assert.equal(payload.intent, "edit");
    await Promise.all(harness.waitUntilJobs);
    assert.equal(harness.webhookCalls.length, 1);
    const event = harness.webhookCalls[0].body;
    assert.equal(event.event, "clip.edit_request");
    assert.equal(event.targetId, "up-shop-1");
    assert.equal(event.metadata.clipId, "up-shop-1");
    assert.equal(event.metadata.filename, "IMG_2048.MOV");
    assert.equal(event.metadata.founder, "Joe Allen IV");
    assert.equal(event.metadata.prompt, "Uploaded raw video: IMG_2048.MOV");
    assert.equal(event.metadata.message, "Uploaded raw video: IMG_2048.MOV");
    assert.match(event.metadata.downloadUrl, /raw\/up-shop-1\.mov/);
    assert.equal(harness.getStudioState().edits["up-shop-1"].at(-1).role, "bot");
  });
});
