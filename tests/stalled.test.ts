import assert from "node:assert/strict";
import test from "node:test";
import { failStalled, updateTranscription } from "../convex/transcriptions";

type Handler = { _handler: (ctx: unknown, args: object) => Promise<unknown> };
const run = (fn: unknown, ctx: unknown, args = {}) => (fn as Handler)._handler(ctx, args);
const MINUTE = 60_000;

test("fails only processing rows with no recent activity", async () => {
  const now = Date.now();
  const rows = [
    { _id: "never-started", status: "processing", _creationTime: now - 16 * MINUTE },
    { _id: "stopped", status: "processing", _creationTime: now - 90 * MINUTE, lastActivityAt: now - 16 * MINUTE },
    { _id: "long-but-active", status: "processing", _creationTime: now - 90 * MINUTE, lastActivityAt: now - 11 * MINUTE },
    { _id: "new", status: "processing", _creationTime: now - MINUTE },
    { _id: "done", status: "completed", _creationTime: now - 90 * MINUTE },
  ];
  const failed: string[] = [];
  const ctx = { db: {
    query: () => ({ withIndex: (_: string, range: (q: unknown) => unknown) => {
      let status: unknown;
      range({ eq: (_field: string, value: unknown) => { status = value; } });
      return { take: async (n: number) => rows.filter(r => r.status === status).slice(0, n) };
    } }),
    patch: async (id: string, fields: { status: string }) => {
      assert.equal(fields.status, "error");
      failed.push(id);
    },
  } };
  await run(failStalled, ctx);
  assert.deepEqual(failed, ["never-started", "stopped"]);
});

test("progress updates count as activity", async () => {
  let saved: { lastActivityAt?: number } = {};
  const before = Date.now();
  await run(updateTranscription, { db: { patch: async (_: string, f: object) => { saved = f; } } },
    { id: "x", status: "processing", progress: 10 });
  assert.ok(saved.lastActivityAt! >= before);
});
