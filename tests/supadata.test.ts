import assert from "node:assert/strict";
import test from "node:test";
import { nativeCaptions } from "../convex/supadata";

const id = "UF8uR6Z6KLc";
const headers = { "x-billable-requests": "1" };
const content = [{ text: "Olá", offset: 7470, duration: 2000 }];

test("requests only native captions and converts milliseconds to seconds", async t => {
  const request = t.mock.method(globalThis, "fetch", async () => Response.json({ content }, { headers }));
  const { usage, turns } = await nativeCaptions(id, "test");
  const [url, options] = request.mock.calls[0].arguments;
  const params = new URL(url).searchParams;
  assert.equal(params.get("mode"), "native");
  assert.equal(params.get("lang"), "pt");
  assert.equal(options.headers["x-api-key"], "test");
  assert.deepEqual(turns, [{ text: "Olá", start: 7.47, end: 7.47 + 2, speaker: 0 }]);
  assert.deepEqual(usage, { status: "found", estimated: false, credits: 1 });
});

test("a billed miss differs from a failed request", async t => {
  const request = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 206, headers }));
  assert.deepEqual((await nativeCaptions(id, "test")).usage, { status: "missing", estimated: false, credits: 1 });
  request.mock.mockImplementation(async () => new Response(null, { status: 403 }));
  assert.equal((await nativeCaptions(id, "test")).usage.status, "failed");
});

test("polls the existing job without resubmitting the video", async t => {
  let first = true;
  const request = t.mock.method(globalThis, "fetch", async () => {
    if (!first) return Response.json({ status: "completed", content });
    first = false;
    return Response.json({ jobId: "job-1" }, { status: 202, headers });
  });
  const result = await nativeCaptions(id, "test");
  assert.equal(request.mock.calls[1].arguments[0], "https://api.supadata.ai/v1/transcript/job-1");
  assert.deepEqual(result.usage, { status: "found", estimated: true, credits: 1 });
});
