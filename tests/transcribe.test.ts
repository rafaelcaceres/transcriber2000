import test from "node:test";
import assert from "node:assert/strict";
import { transcribeSegment } from "../convex/transcribe";

function makeWav(seconds = 1, audible = 0) {
  const wav = Buffer.alloc(44 + seconds * 16000);
  wav.write("RIFF");
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(wav.length - 44, 40);
  wav.fill(32, 44, 44 + audible * 16000);
  return wav;
}

const fileUrl = "https://storage.example/test.wav";
process.env.OPENAI_API_KEY = "test-only";

async function simulate(response: () => Response, seconds = 1, wav = makeWav(), accumulated = "Anterior.") {
  const updates: Record<string, unknown>[] = [];
  const scheduled: Record<string, unknown>[] = [];
  const requests: FormData[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    if (String(url) === fileUrl) {
      return new Response(wav, {
        status: 206,
        headers: {
          "Content-Length": String(wav.length),
          "Content-Range": `bytes 0-${wav.length - 1}/${wav.length}`,
        },
      });
    }
    assert.equal(String(url), "https://api.openai.com/v1/audio/transcriptions");
    requests.push(options?.body as FormData);
    return response();
  };
  try {
    const ctx = {
      runQuery: async () => ({ status: "processing", activeRunId: "run" }),
      runMutation: async (_: unknown, patch: Record<string, unknown>) => updates.push(patch),
      scheduler: {
        runAfter: async (_delay: number, _: unknown, args: Record<string, unknown>) =>
          scheduled.push(args),
      },
    };
    const args = {
      transcriptionId: "id", runId: "run", fileUrl, durationSeconds: seconds,
      segments: [{ startSec: 0, endSec: seconds }],
      accumulated, warnings: [], apiRetries: 0,
    };
    // Exercise the action without running Convex or sending audio to a provider.
    const action = transcribeSegment as unknown as {
      _handler(context: typeof ctx, input: typeof args): Promise<void>;
    };
    await action._handler(ctx, args);
    return { last: updates.at(-1), scheduled, requests };
  } finally {
    globalThis.fetch = originalFetch;
  }
}

const stream = (...events: object[]) => () => new Response(
  events.map(event => `data: ${JSON.stringify(event)}\n\n`).join(""),
  { headers: { "Content-Type": "text/event-stream" } }
);

test("uploads a WAV and uses the final text exactly once", async () => {
  const { last, requests } = await simulate(stream(
    { type: "transcript.text.delta", delta: "Olá" },
    { type: "transcript.text.done", text: "Olá, mundo!" },
  ));
  assert.equal(requests[0].get("model"), "gpt-transcribe");
  assert.equal((requests[0].get("file") as File).name, "audio.wav");
  assert.equal(last?.status, "completed");
  assert.equal(last?.transcription, "Anterior.\n\nOlá, mundo!");
});

test("does not silently accept a stream cut short", async () => {
  const { last, requests } = await simulate(stream({ type: "transcript.text.delta", delta: "Olá" }));
  assert.equal(requests.length, 2);
  assert.deepEqual(last?.cost, { usdPerHour: 0.27, seconds: 1, retrySeconds: 1 });
  assert.equal(last?.status, "incomplete");
  assert.deepEqual(last?.warnings, [{ startSec: 0, endSec: 1, reason: "truncated" }]);
});

test("splits a looping segment without carrying over the loop", async () => {
  const { scheduled } = await simulate(stream({
    type: "transcript.text.delta", delta: "Uma frase longa que se repete. ".repeat(10),
  }), 600);
  assert.equal(scheduled[0].retrySeconds, 600);
  assert.equal(scheduled[0].accumulated, "Anterior.");
  assert.deepEqual(scheduled[0].segments, [
    { startSec: 0, endSec: 300 }, { startSec: 300, endSec: 600 },
  ]);
});

test("splits oversized files even below the usual retry duration", async () => {
  const { scheduled } = await simulate(() => new Response(null, { status: 413 }), 30);
  assert.equal(scheduled[0].retrySeconds, 0);
  assert.deepEqual(scheduled[0].segments, [
    { startSec: 0, endSec: 15 }, { startSec: 15, endSec: 30 },
  ]);
});

const done = (text: string) => stream({ type: "transcript.text.done", text });

test("confirmed silence adds neither warnings nor retries", async () => {
  const { last, requests } = await simulate(done(""), 90, makeWav(90));
  assert.equal(requests.length, 1);
  assert.equal(last?.status, "completed");
  assert.equal(last?.transcription, "Anterior.");
  assert.deepEqual(last?.warnings, []);
});

test("a fully silent recording completes with no text", async () => {
  const { last } = await simulate(done(""), 90, makeWav(90), "");
  assert.equal(last?.status, "completed");
  assert.equal(last?.transcription, "");
});

test("allows short greetings surrounded by long pauses", async () => {
  const greeting = "Bom dia. Bom dia, Mora. Bom dia.";
  const { last } = await simulate(done(greeting), 149, makeWav(149, 9));
  assert.equal(last?.status, "completed");
  assert.equal(last?.transcription, "Anterior.\n\n" + greeting);
});

test("sparse output with sustained sound remains incomplete", async () => {
  const { last } = await simulate(done("Bom dia."), 90, makeWav(90, 85));
  assert.equal(last?.status, "incomplete");
});

test("partial audio cannot prove silence", async () => {
  const { last } = await simulate(done(""), 90, makeWav(1));
  assert.equal(last?.status, "incomplete");
});
