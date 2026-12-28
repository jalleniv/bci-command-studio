import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  classifyStudioChatIntent,
  fallbackStudioChatReply,
  matchLibraryClip,
  sanitizeStudioChatReply,
  writeStudioEdit,
} from "../index.js";

const SUPABASE = "https://xtjrnvdedaltwbbvqidr.supabase.co";
const WEBHOOK = "https://hooks.example.test/grok-bot";
const SIGNED_URL = "https://cdn.example.test/midget-shop.mp4";

const LIBRARY = [
  {
    id: "clip-midget-1",
    title: "Midget shop walkthrough",
    caption: "Quick walkthrough of the shop floor.",
    folder: "Shop B-Roll",
    status: "ready",
    mime: "video/mp4",
    storage_path: "raw/clip-midget-1.mp4",
    render_path: "renders/clip-midget-1.mp4",
    created_at: "2026-12-20T12:00:00.000Z",
  },
  {
    id: "clip-deal-2",
    title: "Deal story kitchen table",
    caption: "Founder story from the kitchen table.",
    folder: "Deal Stories",
    status: "ready",
    mime: "video/mp4",
    storage_path: "raw/clip-deal-2.mp4",
    render_path: "renders/clip-deal-2.mp4",
    created_at: "2026-12-18T12:00:00.000Z",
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
    socials: {
      groups: {
        bci: { platforms: { instagram: { handle: "@bcicapital", connected: true } } },
        joe: { platforms: { tiktok: { handle: "@joe.allen121", connected: true } } },
        samuel: { platforms: {} },
        casey: { platforms: {} },
      },
    },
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
      if (method === "GET") {
        const id = new URL(url).searchParams.get("id")?.replace(/^eq\./, "");
        return jsonResponse(id ? [{ id, status: "queued", payload: {} }] : []);
      }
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
        async run(_model, input) {
          const user = String((input?.messages || []).map((msg) => msg.content).join("\n") || "");
          if (/Intent: edit/.test(user)) {
            return { response: "Cutting the pause at 0:04 now. I'll drop the new cut here when it's ready." };
          }
          return { response: "Hey Joe. What do you want to pull up or work on?" };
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

async function postChat(harness, message, extra = {}) {
  const request = new Request("https://command.bcicapital.io/api/studio/edits", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      clipId: extra.clipId || "general-new-video",
      clipTitle: extra.clipTitle || "General / New Video",
      message,
      ...extra,
    }),
  });
  const started = Date.now();
  const response = await writeStudioEdit(
    "founder-test-token",
    { actor: "Joe Allen IV", displayName: "Joe Allen IV", email: "jalleniv15@gmail.com" },
    request,
    harness.env,
    harness.ctx,
  );
  const latencyMs = Date.now() - started;
  const payload = await response.json();
  return { response, payload, latencyMs };
}

describe("studio chat intent", () => {
  it("classifies greetings, lookups, and heavy edits", () => {
    assert.equal(classifyStudioChatIntent("Hi"), "chat");
    assert.equal(classifyStudioChatIntent("Show me the connected accounts"), "chat");
    assert.equal(classifyStudioChatIntent("Pull up the midget video"), "lookup");
    assert.equal(classifyStudioChatIntent("What's the caption on the midget video?"), "lookup");
    assert.equal(classifyStudioChatIntent("Cut the pause at 0:04"), "edit");
    assert.equal(classifyStudioChatIntent("Make the hook punchier"), "edit");
    assert.equal(classifyStudioChatIntent("Change the caption to Shop floor walkthrough"), "tweak");
    assert.equal(classifyStudioChatIntent("Give me a caption idea"), "chat");
    assert.equal(classifyStudioChatIntent("Uploaded raw video: shop.mp4", { rawUpload: true }), "edit");
  });

  it("matches an existing library clip from a pull-up request", () => {
    const match = matchLibraryClip("Pull up the midget video", LIBRARY);
    assert.equal(match?.id, "clip-midget-1");
  });

  it("sanitizes public BCI chat rules", () => {
    const cleaned = sanitizeStudioChatReply("BCI stands for Business Credit. Guaranteed 2x returns.");
    assert.equal(/\bstands for\b/i.test(cleaned), false);
    assert.equal(/\b2x\b/i.test(cleaned), false);
    assert.match(cleaned, /BCI/);
  });
});

describe("writeStudioEdit fast path", () => {
  let harness;

  beforeEach(() => {
    harness = makeHarness();
  });

  afterEach(() => {
    harness.restore();
  });

  it("answers a greeting in the POST body without firing the webhook", async () => {
    const { payload, latencyMs } = await postChat(harness, "Hi");
    assert.equal(payload.awaitingReply, false);
    assert.equal(payload.videoWork, false);
    assert.equal(payload.intent, "chat");
    assert.equal(payload.reply?.role, "bot");
    assert.match(payload.reply.message, /Joe|pull up|work on/i);
    assert.equal(payload.thread.at(-1).role, "bot");
    assert.equal(harness.webhookCalls.length, 0);
    await Promise.all(harness.waitUntilJobs);
    assert.equal(harness.webhookCalls.length, 0);
    assert.ok(latencyMs < 2000, `greeting latency ${latencyMs}ms`);
    console.log(`greeting fast-path latency: ${latencyMs}ms (worker ${payload.latencyMs}ms)`);
  });

  it("pulls up an existing clip immediately without waking the webhook", async () => {
    const { payload, latencyMs } = await postChat(harness, "Pull up the midget video");
    assert.equal(payload.intent, "lookup");
    assert.equal(payload.videoWork, false);
    assert.equal(payload.dispatchedAsync, false);
    assert.equal(payload.reply.videoClipId, "clip-midget-1");
    assert.match(payload.reply.videoUrl, /renders\/clip-midget-1\.mp4/);
    assert.equal(payload.reply.caption, "Quick walkthrough of the shop floor.");
    assert.match(payload.reply.message, /Midget shop walkthrough/);
    assert.equal(harness.webhookCalls.length, 0);
    await Promise.all(harness.waitUntilJobs);
    assert.equal(harness.webhookCalls.length, 0);
    assert.ok(latencyMs < 2000, `lookup latency ${latencyMs}ms`);
    console.log(`clip lookup fast-path latency: ${latencyMs}ms (worker ${payload.latencyMs}ms)`);
  });

  it("acks a real edit immediately and fires the webhook in the background", async () => {
    const { payload, latencyMs } = await postChat(harness, "Cut the pause at 0:04");
    assert.equal(payload.intent, "edit");
    assert.equal(payload.videoWork, true);
    assert.equal(payload.initialAckPosted, true);
    assert.equal(payload.dispatchedAsync, true);
    assert.equal(payload.awaitingReply, false);
    assert.match(payload.reply.message, /pause at 0:04|Cutting/i);
    assert.doesNotMatch(payload.reply.message, /11 marketing bots are working on that now/i);
    assert.equal(harness.webhookCalls.length, 0, "webhook must not block the POST response");
    assert.ok(latencyMs < 2000, `edit ack latency ${latencyMs}ms`);
    await Promise.all(harness.waitUntilJobs);
    assert.equal(harness.webhookCalls.length, 1);
    assert.equal(harness.webhookCalls[0].body.event, "clip.edit_request");
    assert.equal(harness.webhookCalls[0].body.metadata.initialAckPosted, true);
    assert.equal(harness.webhookCalls[0].body.metadata.videoWork, true);
    console.log(`edit ack latency: ${latencyMs}ms (worker ${payload.latencyMs}ms); webhook fired after waitUntil`);
  });

  it("falls back when Workers AI is unavailable", async () => {
    harness.env = {};
    const { payload } = await postChat(harness, "Hello");
    assert.equal(payload.reply.message, fallbackStudioChatReply({
      actor: { displayName: "Joe Allen IV" },
      message: "Hello",
      intent: "chat",
      library: LIBRARY,
    }));
  });
});
