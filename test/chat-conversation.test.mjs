import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  classifyStudioChatIntent,
  fallbackStudioChatReply,
  parseMetadataTweak,
  writeStudioEdit,
} from "../index.js";

const SUPABASE = "https://xtjrnvdedaltwbbvqidr.supabase.co";
const WEBHOOK = "https://hooks.example.test/grok-bot";
const CANNED_EDIT = /On it, .+\. The 11 marketing bots are working on that now/i;
const CANNED_CHAT = /I can pull up .+, or start an edit if you tell me what to change/i;

const LIBRARY = [
  {
    id: "clip-esop",
    title: "ESOP kitchen table",
    caption: "Founder story from the kitchen table.",
    folder: "Deal Stories",
    status: "finished",
    mime: "video/mp4",
    storage_path: "raw/clip-esop.mp4",
    render_path: "renders/clip-esop.mp4",
    duration_sec: 28,
    created_by: "Joe Allen IV",
    created_at: "2026-12-20T12:00:00.000Z",
  },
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
    duration_sec: 19,
    created_by: "Joe Allen IV",
    created_at: "2026-12-27T18:00:00.000Z",
  },
];

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function makeHarness(options = {}) {
  const webhookCalls = [];
  const waitUntilJobs = [];
  const jobWrites = [];
  const clipPatches = [];
  const aiCalls = [];
  let clips = LIBRARY.map((clip) => ({ ...clip }));
  let studioState = {
    socials: { groups: {} },
    posts: [],
    edits: {},
    visuals: {
      "clip-joe-talk": {
        description: "Joe Allen IV talking to camera.",
        people: ["Joe"],
      },
    },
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
    if (url.includes("/rest/v1/command_clips")) {
      const id = new URL(url).searchParams.get("id")?.replace(/^eq\./, "");
      if (method === "PATCH") {
        clipPatches.push({ id, body });
        clips = clips.map((clip) => (clip.id === id ? { ...clip, ...body } : clip));
        return jsonResponse(clips.filter((clip) => clip.id === id));
      }
      return jsonResponse(id ? clips.filter((clip) => clip.id === id) : clips);
    }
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
      jobWrites.push(body);
      return jsonResponse(Array.isArray(body) ? body : [body || { id: "job-test" }]);
    }
    if (url.includes("/rest/v1/command_outcomes")) return jsonResponse([{ id: "out-test" }]);
    if (url.startsWith(SUPABASE)) return jsonResponse([]);
    return originalFetch(input, init);
  };

  return {
    webhookCalls,
    waitUntilJobs,
    jobWrites,
    clipPatches,
    aiCalls,
    ctx: {
      waitUntil(promise) {
        waitUntilJobs.push(Promise.resolve(promise));
      },
    },
    env: options.ai === false ? {} : {
      AI: {
        async run(model, input) {
          aiCalls.push({ model, input });
          const user = String((input?.messages || []).map((msg) => msg.content).join("\n") || "");
          const founderMessage = String((user.match(/Founder message: (.*)$/m) || [])[1] || "");
          if (/Intent: tweak/.test(user)) {
            const caption = (user.match(/Requested tweak: caption -> (.+?)(?: \(saved\))?$/m) || [])[1] || "the new caption";
            return { response: `Updated the ESOP kitchen table caption to "${caption.trim()}".` };
          }
          if (/Intent: edit/.test(user)) {
            return { response: `Working "${founderMessage}" on ESOP kitchen table now. I'll drop the cut here when it's ready.` };
          }
          if (/Intent: lookup/.test(user) && /Matched clip: IMG_2048/.test(user)) {
            return { response: "Pulled up IMG_2048, the clip of you talking." };
          }
          if (/Intent: lookup/.test(user) && /Matched clip: ESOP kitchen table/.test(user)) {
            return { response: "Here's ESOP kitchen table." };
          }
          if (/hook idea|caption idea/i.test(founderMessage)) {
            return { response: `For "${founderMessage}", try a short hook that names the shop in the first second.` };
          }
          if (/clip 3/i.test(founderMessage)) {
            return { response: "Clip 3 felt a little slow in the middle, but the open is strong." };
          }
          if (/make that shorter/i.test(founderMessage)) {
            return { response: "I'll tighten ESOP kitchen table and drop the shorter cut here." };
          }
          return { response: `Got it, Joe. You said "${founderMessage}". What should we do next?` };
        },
      },
    },
    restore() {
      globalThis.fetch = originalFetch;
    },
    getStudioState() {
      return studioState;
    },
    getClip(id) {
      return clips.find((clip) => clip.id === id);
    },
  };
}

async function postChat(harness, message, extra = {}) {
  const request = new Request("https://command.bcicapital.io/api/studio/edits", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      clipId: extra.clipId || "clip-esop",
      clipTitle: extra.clipTitle || "ESOP kitchen table",
      message,
      ...extra,
    }),
  });
  const response = await writeStudioEdit(
    "founder-test-token",
    extra.actor || { actor: "Joe Allen IV", displayName: "Joe Allen IV", email: "jalleniv15@gmail.com" },
    request,
    harness.env,
    harness.ctx,
  );
  const payload = await response.json();
  return { response, payload };
}

describe("conversational chat routing", () => {
  it("classifies talk, tweaks, lookups, and real video edits", () => {
    assert.equal(classifyStudioChatIntent("hey what's up"), "chat");
    assert.equal(classifyStudioChatIntent("give me a hook idea"), "chat");
    assert.equal(classifyStudioChatIntent("what did you think of clip 3?"), "chat");
    assert.equal(classifyStudioChatIntent("change the caption to After hours at the shop"), "tweak");
    assert.equal(classifyStudioChatIntent("rename this to Night open"), "tweak");
    assert.equal(classifyStudioChatIntent("pull up the ESOP clip"), "lookup");
    assert.equal(classifyStudioChatIntent("pull up the clip of me"), "lookup");
    assert.equal(classifyStudioChatIntent("make that shorter"), "edit");
    assert.equal(classifyStudioChatIntent("cut the stumble at 0:08"), "edit");
    assert.equal(classifyStudioChatIntent("burn in the new caption"), "edit");
    assert.deepEqual(parseMetadataTweak("change the caption to After hours at the shop"), {
      field: "caption",
      value: "After hours at the shop",
    });
  });
});

describe("writeStudioEdit conversation", () => {
  let harness;

  beforeEach(() => {
    harness = makeHarness();
  });

  afterEach(() => {
    harness.restore();
  });

  it("returns distinct contextual replies across casual multi-turn chat", async () => {
    const first = await postChat(harness, "hey what's up");
    const second = await postChat(harness, "give me a hook idea");
    const third = await postChat(harness, "what did you think of clip 3?");
    const replies = [first, second, third].map((row) => row.payload.reply.message);
    assert.equal(first.payload.intent, "chat");
    assert.equal(second.payload.intent, "chat");
    assert.equal(third.payload.intent, "chat");
    assert.equal(first.payload.videoWork, false);
    assert.equal(second.payload.videoWork, false);
    assert.equal(new Set(replies).size, 3);
    for (const reply of replies) {
      assert.doesNotMatch(reply, CANNED_EDIT);
      assert.doesNotMatch(reply, CANNED_CHAT);
    }
    assert.match(second.payload.reply.message, /hook/i);
    assert.match(third.payload.reply.message, /clip 3|slow|open/i);
    assert.equal(harness.webhookCalls.length, 0);
    await Promise.all(harness.waitUntilJobs);
    assert.equal(harness.webhookCalls.length, 0);
    assert.equal(harness.jobWrites.length, 0);
  });

  it("applies a caption tweak immediately without queuing a render job", async () => {
    const { payload } = await postChat(harness, "change the caption to After hours at the shop");
    assert.equal(payload.intent, "tweak");
    assert.equal(payload.videoWork, false);
    assert.equal(payload.tweakApplied, true);
    assert.equal(payload.dispatchedAsync, false);
    assert.match(payload.reply.message, /After hours at the shop/);
    assert.equal(harness.clipPatches.length, 1);
    assert.equal(harness.clipPatches[0].id, "clip-esop");
    assert.equal(harness.clipPatches[0].body.caption, "After hours at the shop");
    assert.equal(harness.getClip("clip-esop").caption, "After hours at the shop");
    assert.equal(harness.webhookCalls.length, 0);
    await Promise.all(harness.waitUntilJobs);
    assert.equal(harness.webhookCalls.length, 0);
    assert.equal(harness.jobWrites.filter((row) => row && row.event_type === "clip.edit_request").length, 0);
  });

  it("queues a real video-edit tweak with a specific contextual reply", async () => {
    const { payload } = await postChat(harness, "make that shorter");
    assert.equal(payload.intent, "edit");
    assert.equal(payload.videoWork, true);
    assert.equal(payload.dispatchedAsync, true);
    assert.match(payload.reply.message, /shorter|tighten|ESOP kitchen table/i);
    assert.doesNotMatch(payload.reply.message, CANNED_EDIT);
    await Promise.all(harness.waitUntilJobs);
    assert.equal(harness.webhookCalls.length, 1);
    assert.equal(harness.webhookCalls[0].body.event, "clip.edit_request");
    assert.equal(harness.webhookCalls[0].body.metadata.message, "make that shorter");
    assert.equal(harness.webhookCalls[0].body.metadata.videoWork, true);
  });

  it("still pulls up the founder clip of me", async () => {
    const { payload } = await postChat(harness, "pull up the clip of me", {
      clipId: "general-new-video",
      clipTitle: "General / New Video",
    });
    assert.equal(payload.intent, "lookup");
    assert.equal(payload.reply.videoClipId, "clip-joe-talk");
    assert.match(payload.reply.message, /IMG_2048/);
    assert.equal(harness.webhookCalls.length, 0);
  });

  it("falls back to distinct contextual replies when the LLM is unavailable", async () => {
    harness.env = {};
    const first = await postChat(harness, "hey what's up");
    const second = await postChat(harness, "give me a hook idea");
    const third = await postChat(harness, "what did you think of clip 3?");
    const replies = [first, second, third].map((row) => row.payload.reply.message);
    assert.equal(new Set(replies).size, 3);
    for (const reply of replies) {
      assert.doesNotMatch(reply, CANNED_EDIT);
      assert.doesNotMatch(reply, CANNED_CHAT);
    }
    assert.match(second.payload.reply.message, /hook idea/i);
    assert.match(third.payload.reply.message, /clip 3/i);

    const tweak = await postChat(harness, "change the caption to Night open");
    assert.equal(tweak.payload.intent, "tweak");
    assert.equal(tweak.payload.videoWork, false);
    assert.match(tweak.payload.reply.message, /Night open/);

    const edit = await postChat(harness, "cut the stumble at 0:08");
    assert.equal(edit.payload.intent, "edit");
    assert.match(edit.payload.reply.message, /stumble at 0:08|ESOP kitchen table/i);
    assert.doesNotMatch(edit.payload.reply.message, CANNED_EDIT);
    assert.notEqual(
      fallbackStudioChatReply({
        actor: { displayName: "Joe Allen IV" },
        message: "hey what's up",
        intent: "chat",
        library: LIBRARY,
      }),
      fallbackStudioChatReply({
        actor: { displayName: "Joe Allen IV" },
        message: "give me a hook idea",
        intent: "chat",
        library: LIBRARY,
      }),
    );
  });
});
