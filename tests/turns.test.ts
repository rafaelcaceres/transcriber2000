import test from "node:test";
import assert from "node:assert/strict";
import { groupWords, formatTurns } from "../convex/turns";

const word = (text: string, start: number, speakerId = "speaker_7") =>
  ({ text, start, end: start + 0.4, speakerId, type: "word" });
const space = { type: "spacing", text: " " };

test("preserves timing, speaker identity and punctuation across interruptions", () => {
  const turns = groupWords([
    word("Bom", 245.32), space, word("dia!", 246), space,
    word("Oi!", 247, "speaker_2"), space, word("Olá.", 4801.8),
  ]);
  assert.deepEqual(turns.map(t => t.start), [245.32, 247, 4801.8]);
  assert.equal(formatTurns(turns),
    "[00:04:05] Speaker 1 — Bom dia!\n\n[00:04:07] Speaker 2 — Oi!\n\n[01:20:01] Speaker 1 — Olá.");
});

test("silence does not introduce speakers and pauses start a new timestamp", () => {
  assert.deepEqual(groupWords([space]), []);
  const turns = groupWords([word("Oi", 0), space, word("Rafa", 10)]);
  assert.deepEqual(turns.map(t => t.speaker), [1, 1]);
});

test("does not invent timestamps for missing word timings", () => {
  assert.throws(() => groupWords([{ type: "word", text: "Oi" }]));
});
