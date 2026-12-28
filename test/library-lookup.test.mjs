import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  classifyStudioChatIntent,
  fallbackStudioChatReply,
  matchLibraryClip,
  writeStudioEdit,
} from "../index.js";

const SUPABASE = "https://xtjrnvdedaltwbbvqidr.supabase.co";
const WEBHOOK = "https://hooks.example.test/grok-bot";
const CANNED_MENU = /Ask me to pull up a finished clip, or tell me what you want changed/i;
const CANNED_MISS = /I couldn't find that clip in Finished Library/i;

const LIBRARY = [
  {
    id: "clip-joe-talk",
    title: "IMG_2048",
    filename: "joe-talking.mp4",
    caption: "Joe talking on camera about the shop.",
    folder: "Founders On-Camera",
    status: "finished",
    mime: "video/mp4",
    storage_path: "raw/clip-joe-talk.mp4",
    render_path: "renders/clip-joe-talk.mp4",
    thumb_path: "thumbs/clip-joe-talk.jpg",
    auto_sorted_reason: "Founder talking head",
    created_by: "Joe Allen IV",
    created_at: "2026-12-27T18:00:00.000Z",
  },
  {
    id: "photo-shop",
    title: "Storefront still",
    filename: "storefront.jpg",
    caption: "Front of the shop at golden hour.",
    folder: "Shop B-Roll",
    status: "raw",
    mime: "image/jpeg",
    storage_path: "raw/photo-shop.jpg",
    render_path: null,
    thumb_path: "thumbs/photo-shop.jpg",
    auto_sorted_reason: "Shop exterior photo",
    created_by: "Casey Adams",
    created_at: "2026-12-26T12:00:00.000Z",
  },
  {
    id: "clip-casey",
    title: "Casey shop walk",
    filename: "casey-walk.mp4",
    caption: "Casey walking the floor.",
    folder: "Founders On-Camera",
    status: "cutting",
    mime: "video/mp4",
    storage_path: "raw/clip-casey.mp4",
    render_path: null,
    thumb_path: "thumbs/clip-casey.jpg",
    auto_sorted_reason: "Casey on camera",
    created_by: "Casey Adams",
    created_at: "2026-12-25T12:00:00.000Z",
  },
];

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function makeHarness(library = LIBRARY, options = {}) {
  const webhookCalls = [];
  const waitUntilJobs = [];
  const aiCalls = [];
  let studioState = {
    socials: { groups: {} },
    posts: [],
    edits: {},
    visuals: options.visuals === undefined ? {
      "clip-joe-talk": {
        description: "Joe Allen IV talking to camera, curly light hair, dark suit.",
        people: ["Joe"],
        taggedAt: "2026-12-27T18:05:00.000Z",
      },
      "photo-shop": {
        description: "Empty storefront photo with no people.",
        people: [],
        taggedAt: "2026-12-26T12:05:00.000Z",
      },
      "clip-casey": {
        description: "Casey Adams walking through the shop, short beard.",
        people: ["Casey"],
        taggedAt: "2026-12-25T12:05:00.000Z",
      },
    } : options.visuals,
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
    if (url.includes("/rest/v1/command_clips")) return jsonResponse(library);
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
    if (url.startsWith("https://bcicapital.io/images/")) {
      return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      });
    }
    if (url.startsWith(SUPABASE)) return jsonResponse([]);
    return originalFetch(input, init);
  };

  return {
    webhookCalls,
    waitUntilJobs,
    aiCalls,
    ctx: {
      waitUntil(promise) {
        waitUntilJobs.push(Promise.resolve(promise));
      },
    },
    env: {
      AI: {
        async run(model, input) {
          aiCalls.push({ model, input });
          const user = String(
            (input?.messages || []).map((msg) => msg.content).join("\n")
            || input?.prompt
            || "",
          );
          const founderMessage = String((user.match(/Founder message: (.*)$/m) || [])[1] || "");
          if (/llama-3.2-11b-vision/i.test(String(model))) {
            return { response: JSON.stringify({ description: "A person on camera.", people: ["person"] }) };
          }
          if (/Matched clip: Storefront still/i.test(user)) {
            return { response: "Here's Storefront still, the shop photo from the library." };
          }
          if (/Matched clip: IMG_2048/i.test(user)) {
            return { response: "Pulled up IMG_2048, the video of you talking." };
          }
          if (/Matched clip: Casey shop walk/i.test(user)) {
            return { response: "Here's Casey shop walk." };
          }
          if (/what(?:'s| is) in the library/i.test(founderMessage) || /underwater basket weaving/i.test(founderMessage)) {
            return { response: "In the library right now: IMG_2048, Storefront still, and Casey shop walk." };
          }
          return { response: "Yeah, I can pull that up. Want the talking video or the shop photo?" };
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
    extra.actor || { actor: "Joe Allen IV", displayName: "Joe Allen IV", email: "jalleniv15@gmail.com" },
    request,
    harness.env,
    harness.ctx,
  );
  const latencyMs = Date.now() - started;
  const payload = await response.json();
  return { response, payload, latencyMs };
}

describe("library lookup intent and matching", () => {
  it("treats photo requests and pull-it-up follow-ups as lookups", () => {
    assert.equal(classifyStudioChatIntent("pull up the photo"), "lookup");
    assert.equal(classifyStudioChatIntent("pull up the video of me talking"), "lookup");
    assert.equal(classifyStudioChatIntent("pull it up"), "lookup");
    assert.equal(classifyStudioChatIntent("show me what's in the library"), "lookup");
  });

  it("matches a photo and a talking video from natural descriptions", () => {
    const photo = matchLibraryClip("pull up the photo", LIBRARY, { actorName: "Joe Allen IV" });
    assert.equal(photo?.id, "photo-shop");
    const talking = matchLibraryClip("pull up the video of me talking", LIBRARY, {
      actorName: "Joe Allen IV",
      visuals: {
        "clip-joe-talk": { description: "Joe Allen IV talking to camera", people: ["Joe"] },
      },
    });
    assert.equal(talking?.id, "clip-joe-talk");
  });

  it("does not treat a Casey-titled clip as Joe just because Joe uploaded it", () => {
    const liveLibrary = [
      {
        id: "casey-ai",
        title: "casey-bci-apartment-highfive-15s-v4",
        filename: "casey-bci-apartment-highfive-15s-v4.mp4",
        caption: "Apartment high five",
        mime: "video/mp4",
        status: "finished",
        created_by: "Joe Allen IV",
        render_path: "renders/casey-ai.mp4",
      },
      {
        id: "img-6145",
        title: "IMG_6145",
        filename: "IMG_6145.MOV",
        caption: "IMG_6145",
        mime: "video/quicktime",
        status: "raw",
        created_by: "Joe Allen IV",
        storage_path: "raw/img-6145.mov",
      },
    ];
    const match = matchLibraryClip("pull up the clip of me", liveLibrary, {
      actorName: "Joe Allen IV",
      actorEmail: "jalleniv15@gmail.com",
      actor: { displayName: "Joe Allen IV", email: "jalleniv15@gmail.com" },
    });
    assert.notEqual(match?.id, "casey-ai");
    assert.equal(match?.id, "img-6145");
    const unnamed = matchLibraryClip("pull up the clip of me", [
      liveLibrary[0],
      { ...liveLibrary[1], created_by: "Casey Adams" },
    ], {
      actorName: "Joe Allen IV",
      actorEmail: "jalleniv15@gmail.com",
      actor: { displayName: "Joe Allen IV", email: "jalleniv15@gmail.com" },
    });
    assert.equal(unnamed, null);
  });
});

describe("writeStudioEdit library pull-up", () => {
  let harness;

  beforeEach(() => {
    harness = makeHarness();
  });

  afterEach(() => {
    harness.restore();
  });

  it("pulls up a library photo with a signed image URL", async () => {
    const { payload, latencyMs } = await postChat(harness, "pull up the photo");
    assert.equal(payload.intent, "lookup");
    assert.equal(payload.reply.videoClipId, "photo-shop");
    assert.match(payload.reply.videoUrl, /raw\/photo-shop\.jpg/);
    assert.equal(payload.reply.mime, "image/jpeg");
    assert.match(payload.reply.message, /Storefront still|photo/i);
    assert.doesNotMatch(payload.reply.message, CANNED_MENU);
    assert.doesNotMatch(payload.reply.message, CANNED_MISS);
    assert.ok(harness.aiCalls.length >= 1, "lookup replies should go through Workers AI");
    assert.ok(latencyMs < 2000, `photo lookup latency ${latencyMs}ms`);
  });

  it("pulls up a video from a natural description of Joe talking", async () => {
    const { payload, latencyMs } = await postChat(harness, "pull up the video of me talking");
    assert.equal(payload.intent, "lookup");
    assert.equal(payload.reply.videoClipId, "clip-joe-talk");
    assert.match(payload.reply.videoUrl, /renders\/clip-joe-talk\.mp4/);
    assert.match(payload.reply.message, /IMG_2048|talking/i);
    assert.doesNotMatch(payload.reply.message, CANNED_MISS);
    assert.ok(latencyMs < 2000, `talking-video lookup latency ${latencyMs}ms`);
  });

  it("handles the live multi-turn follow-up instead of a canned menu reply", async () => {
    const first = await postChat(harness, "pull up the video of me talking");
    assert.equal(first.payload.reply.videoClipId, "clip-joe-talk");

    const second = await postChat(harness, "its the video of a person");
    assert.equal(second.payload.intent, "lookup");
    assert.equal(second.payload.reply.videoClipId, "clip-joe-talk");
    assert.doesNotMatch(second.payload.reply.message, CANNED_MENU);
    assert.match(second.payload.reply.message, /IMG_2048|person|talking|video/i);

    const third = await postChat(harness, "pull it up");
    assert.equal(third.payload.intent, "lookup");
    assert.equal(third.payload.reply.videoClipId, "clip-joe-talk");
    assert.match(third.payload.reply.videoUrl, /clip-joe-talk/);
    assert.doesNotMatch(third.payload.reply.message, CANNED_MENU);
  });

  it("lists real library titles when the request is ambiguous or unmatched", async () => {
    const miss = await postChat(harness, "pull up the underwater basket weaving clip");
    assert.equal(miss.payload.intent, "lookup");
    assert.equal(miss.payload.reply.videoClipId, undefined);
    assert.match(miss.payload.reply.message, /IMG_2048/);
    assert.match(miss.payload.reply.message, /Storefront still/);
    assert.match(miss.payload.reply.message, /Casey shop walk/);
    assert.doesNotMatch(miss.payload.reply.message, CANNED_MISS);
    assert.doesNotMatch(miss.payload.reply.message, CANNED_MENU);

    const list = await postChat(harness, "show me what's in the library");
    assert.equal(list.payload.intent, "lookup");
    assert.match(list.payload.reply.message, /IMG_2048/);
    assert.match(list.payload.reply.message, /Storefront still/);
    assert.match(list.payload.reply.message, /Casey shop walk/);
  });

  it("never falls back to the robotic canned menu when AI is down", async () => {
    harness.env = {};
    const follow = await postChat(harness, "pull it up");
    assert.doesNotMatch(follow.payload.reply.message, CANNED_MENU);
    assert.match(follow.payload.reply.message, /IMG_2048|Storefront still|Casey shop walk|library/i);

    const chat = await postChat(harness, "its the video of a person");
    assert.doesNotMatch(chat.payload.reply.message, CANNED_MENU);
    assert.match(chat.payload.reply.message, /IMG_2048|person|video|library/i);
  });

  it("uses founder profile context so Casey's clip resolves", async () => {
    const { payload } = await postChat(harness, "find Casey's clip");
    assert.equal(payload.reply.videoClipId, "clip-casey");
    assert.match(payload.reply.message, /Casey shop walk|Casey/i);
  });

  it("does not attach Casey's clip when Joe asks for the clip of me", async () => {
    harness.restore();
    harness = makeHarness([
      {
        id: "casey-ai",
        title: "casey-bci-apartment-highfive-15s-v4",
        filename: "casey-bci-apartment-highfive-15s-v4.mp4",
        caption: "Apartment high five",
        folder: "Founders On-Camera",
        status: "finished",
        mime: "video/mp4",
        storage_path: "raw/casey-ai.mp4",
        render_path: "renders/casey-ai.mp4",
        created_by: "Joe Allen IV",
        created_at: "2026-12-28T06:00:00.000Z",
      },
      {
        id: "img-6145",
        title: "IMG_6145",
        filename: "IMG_6145.MOV",
        caption: "IMG_6145",
        folder: "Founders On-Camera",
        status: "raw",
        mime: "video/quicktime",
        storage_path: "raw/img-6145.mov",
        created_by: "Joe Allen IV",
        created_at: "2026-12-27T12:00:00.000Z",
      },
    ]);
    const { payload, latencyMs } = await postChat(harness, "pull up the clip of me");
    assert.equal(payload.intent, "lookup");
    assert.notEqual(payload.reply.videoClipId, "casey-ai");
    assert.equal(payload.reply.videoClipId, "img-6145");
    assert.doesNotMatch(payload.reply.message, /Close ones:/i);
    assert.match(payload.reply.message, /IMG_6145/);
    assert.ok(latencyMs < 2000, `clip-of-me latency ${latencyMs}ms`);
  });

  it("does not block the chat reply on slow vision tagging", async () => {
    harness.restore();
    harness = makeHarness(LIBRARY, { visuals: {} });
    harness.env.AI.run = async (model, input) => {
      harness.aiCalls.push({ model, input });
      if (/llama-3.2-11b-vision/i.test(String(model))) {
        await new Promise((resolve) => setTimeout(resolve, 5000));
        return { response: JSON.stringify({ description: "A person on camera.", people: ["person"] }) };
      }
      return { response: "I can pull up IMG_2048, Storefront still, or Casey shop walk. Which one do you want?" };
    };
    const started = Date.now();
    const { payload } = await postChat(harness, "pull up the clip of me");
    const latencyMs = Date.now() - started;
    assert.ok(latencyMs < 2000, `vision must not block chat, latency ${latencyMs}ms`);
    assert.doesNotMatch(payload.reply.message, /Close ones:/i);
  });
});

describe("helpful fallback copy", () => {
  it("does not use the old canned menu line", () => {
    const reply = fallbackStudioChatReply({
      actor: { displayName: "Joe Allen IV" },
      message: "pull it up",
      intent: "lookup",
      library: LIBRARY,
    });
    assert.doesNotMatch(reply, CANNED_MENU);
    assert.match(reply, /IMG_2048|Storefront still|Casey shop walk/);
  });
});
