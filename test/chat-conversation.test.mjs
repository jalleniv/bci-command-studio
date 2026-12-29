import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  classifyStudioChatIntent,
  extractAiText,
  fallbackStudioChatReply,
  parseMetadataTweak,
  stripStudioChatSpeakerLabel,
  STUDIO_CHAT_MODELS,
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

const SCORE_LIBRARY = [
  {
    id: "clip-scored-82",
    title: "Samuel — Own the Machine (v4 · 8.2/10)",
    caption: "Trading hours for a paycheck.",
    folder: "Deal Stories",
    status: "finished",
    mime: "video/mp4",
    storage_path: "raw/clip-scored-82.mp4",
    render_path: "renders/clip-scored-82.mp4",
    created_by: "Joe Allen IV",
    created_at: "2026-12-28T12:00:00.000Z",
  },
  {
    id: "clip-unscored-path",
    title: "Planned path to employee ownership",
    caption: "We buy a company and build a planned path to employee ownership.",
    folder: "Deal Stories",
    status: "finished",
    mime: "video/mp4",
    storage_path: "raw/clip-unscored-path.mp4",
    render_path: "renders/clip-unscored-path.mp4",
    created_by: "Joe Allen IV",
    created_at: "2026-12-27T12:00:00.000Z",
  },
  {
    id: "clip-unscored-dog",
    title: "Dog Laughing",
    caption: "Your laughing-dog video is ready.",
    folder: "Shop B-Roll",
    status: "finished",
    mime: "video/mp4",
    storage_path: "raw/clip-unscored-dog.mp4",
    render_path: "renders/clip-unscored-dog.mp4",
    created_by: "Joe Allen IV",
    created_at: "2026-12-26T12:00:00.000Z",
  },
];

const JOE_DELETE_UNSCORED = "i want you to dealte all of the footage that doesn't have a score out of 10";
const JOE_PULL_UNSCORED = "pull of of the ones that dont have a score";
const ECHO_MENU = /I got\s+"[^"]+"\.\s*Want me to pull a clip, change a caption, or start an edit\?/i;
const GENERIC_MENU = /Want me to pull a clip, change a caption, or start an edit\?/i;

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
  let clips = (options.library || LIBRARY).map((clip) => ({ ...clip }));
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
    assert.equal(classifyStudioChatIntent(JOE_DELETE_UNSCORED), "delete");
    assert.equal(classifyStudioChatIntent(JOE_PULL_UNSCORED), "lookup");
    assert.equal(classifyStudioChatIntent("remove the stumble at 0:08"), "edit");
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

describe("studio chat model parsing and reply variety", () => {
  it("puts llama first and reads reasoning-model null content as missing", () => {
    assert.equal(STUDIO_CHAT_MODELS[0], "@cf/meta/llama-3.3-70b-instruct-fp8-fast");
    assert.equal(extractAiText({
      choices: [{ message: { content: null }, finish_reason: "length" }],
    }), "");
    assert.equal(extractAiText({
      response: "",
      choices: [{ message: { content: [{ type: "text", text: "Pulled up IMG_2048." }] } }],
    }), "Pulled up IMG_2048.");
    assert.equal(extractAiText({ response: "Here's ESOP kitchen table." }), "Here's ESOP kitchen table.");
    assert.equal(stripStudioChatSpeakerLabel("Command Studio: Want me to open the kitchen clip?"), "Want me to open the kitchen clip?");
    assert.equal(stripStudioChatSpeakerLabel("Bot: Ready when you are."), "Ready when you are.");
  });

  it("calls llama first and skips a null-content reasoning reply", async () => {
    const harness = makeHarness();
    harness.env.AI.run = async (model, input) => {
      harness.aiCalls.push({ model, input });
      if (/llama-3.3-70b/i.test(String(model))) {
        return { choices: [{ message: { content: null }, finish_reason: "length" }] };
      }
      return { response: "Command Studio: The shop hook can open on the storefront." };
    };
    try {
      const { payload } = await postChat(harness, "give me a hook idea");
      assert.equal(harness.aiCalls[0].model, "@cf/meta/llama-3.3-70b-instruct-fp8-fast");
      assert.ok(harness.aiCalls.some((call) => /glm-4.7-flash|gemma-4-26b/i.test(String(call.model))));
      const backup = harness.aiCalls.find((call) => /glm-4.7-flash|gemma-4-26b/i.test(String(call.model)));
      assert.equal(backup.input?.chat_template_kwargs?.enable_thinking, false);
      assert.equal(payload.reply.message.startsWith("Command Studio:"), false);
      assert.match(payload.reply.message, /shop hook|storefront/i);
      assert.equal(payload.reply.model, backup.model);
    } finally {
      harness.restore();
    }
  });

  it("formats history without speaker labels and stores the llama model id", async () => {
    const harness = makeHarness();
    try {
      const first = await postChat(harness, "hey what's up");
      assert.equal(first.payload.reply.model, "@cf/meta/llama-3.3-70b-instruct-fp8-fast");
      await postChat(harness, "give me a hook idea");
      const chatCall = [...harness.aiCalls].reverse().find((call) => Array.isArray(call.input?.messages));
      const history = chatCall.input.messages.filter((msg) => msg.role === "user" || msg.role === "assistant");
      for (const msg of history) {
        assert.doesNotMatch(String(msg.content || ""), /^(Command Studio|Joe Allen IV|Founder|Bot):/i);
      }
    } finally {
      harness.restore();
    }
  });

  it("gives five distinct generic fallbacks without listing the full library", async () => {
    const harness = makeHarness({ ai: false });
    const messages = [
      "sounds good",
      "ok cool",
      "let's keep going",
      "that works for me",
      "alright then",
    ];
    try {
      const replies = [];
      for (const message of messages) {
        const { payload } = await postChat(harness, message);
        replies.push(payload.reply.message);
        assert.equal(payload.reply.model, "fallback");
        assert.equal(payload.reply.message.includes("ESOP kitchen table") && payload.reply.message.includes("IMG_2048"), false);
        assert.doesNotMatch(payload.reply.message, /I can pull up ESOP kitchen table, IMG_2048/i);
      }
      assert.equal(new Set(replies).size, 5);
    } finally {
      harness.restore();
    }
  });
});

describe("score lookup and confirmed clip delete", () => {
  let harness;

  beforeEach(() => {
    harness = makeHarness({ library: SCORE_LIBRARY });
  });

  afterEach(() => {
    harness.restore();
  });

  it("asks to confirm deleting unscored footage and does not archive yet", async () => {
    const { payload } = await postChat(harness, JOE_DELETE_UNSCORED, {
      clipId: "general-new-video",
      clipTitle: "General / New Video",
    });
    assert.equal(payload.intent, "delete");
    assert.equal(payload.videoWork, false);
    assert.match(payload.reply.message, /Planned path to employee ownership/);
    assert.match(payload.reply.message, /Dog Laughing/);
    assert.doesNotMatch(payload.reply.message, /Own the Machine/);
    assert.match(payload.reply.message, /\b(yes|confirm)\b/i);
    assert.equal(harness.getClip("clip-unscored-path").status, "finished");
    assert.equal(harness.getClip("clip-unscored-dog").status, "finished");
    assert.equal(harness.getClip("clip-scored-82").status, "finished");
    assert.equal(harness.clipPatches.length, 0);
    assert.equal(harness.jobWrites.length, 0);
  });

  it("archives exactly the pending unscored clips after a founder yes", async () => {
    await postChat(harness, JOE_DELETE_UNSCORED, {
      clipId: "general-new-video",
      clipTitle: "General / New Video",
    });
    const { payload } = await postChat(harness, "yes", {
      clipId: "general-new-video",
      clipTitle: "General / New Video",
    });
    assert.match(payload.reply.message, /Planned path to employee ownership/);
    assert.match(payload.reply.message, /Dog Laughing/);
    assert.equal(harness.getClip("clip-unscored-path").status, "archived");
    assert.equal(harness.getClip("clip-unscored-dog").status, "archived");
    assert.equal(harness.getClip("clip-scored-82").status, "finished");
    assert.equal(harness.clipPatches.length, 2);
    assert.deepEqual(harness.clipPatches.map((row) => row.id).sort(), ["clip-unscored-dog", "clip-unscored-path"]);
    for (const patch of harness.clipPatches) {
      assert.equal(patch.body.status, "archived");
    }
  });

  it("lists unscored clips for Joe's pull-up typo without deleting anything", async () => {
    const { payload } = await postChat(harness, JOE_PULL_UNSCORED, {
      clipId: "general-new-video",
      clipTitle: "General / New Video",
    });
    assert.equal(payload.intent, "lookup");
    assert.match(payload.reply.message, /Planned path to employee ownership/);
    assert.match(payload.reply.message, /Dog Laughing/);
    assert.doesNotMatch(payload.reply.message, /Own the Machine/);
    const attachedIds = [
      payload.reply.videoClipId,
      ...((payload.reply.clips || []).map((clip) => clip.id)),
    ].filter(Boolean);
    assert.ok(attachedIds.includes("clip-unscored-path"));
    assert.ok(attachedIds.includes("clip-unscored-dog"));
    assert.equal(attachedIds.includes("clip-scored-82"), false);
    assert.equal(harness.clipPatches.length, 0);
    assert.equal(harness.getClip("clip-unscored-path").status, "finished");
  });

  it("never echoes the founder message or the canned menu when the LLM is unavailable", async () => {
    harness.env = {};
    const first = await postChat(harness, JOE_DELETE_UNSCORED, {
      clipId: "general-new-video",
      clipTitle: "General / New Video",
    });
    harness.restore();
    harness = makeHarness({ library: SCORE_LIBRARY, ai: false });
    const second = await postChat(harness, JOE_PULL_UNSCORED, {
      clipId: "general-new-video",
      clipTitle: "General / New Video",
    });
    for (const reply of [first.payload.reply.message, second.payload.reply.message]) {
      assert.doesNotMatch(reply, ECHO_MENU);
      assert.doesNotMatch(reply, GENERIC_MENU);
      assert.equal(reply.includes(`"${JOE_DELETE_UNSCORED}"`), false);
      assert.equal(reply.includes(`"${JOE_PULL_UNSCORED}"`), false);
    }
    assert.match(first.payload.reply.message, /Planned path to employee ownership/);
    assert.match(second.payload.reply.message, /Dog Laughing/);
    const fallback = fallbackStudioChatReply({
      actor: { displayName: "Joe Allen IV" },
      message: JOE_DELETE_UNSCORED,
      intent: "delete",
      library: SCORE_LIBRARY,
    });
    assert.doesNotMatch(fallback, ECHO_MENU);
    assert.doesNotMatch(fallback, GENERIC_MENU);
    assert.equal(fallback.includes(`"${JOE_DELETE_UNSCORED}"`), false);
  });
});
