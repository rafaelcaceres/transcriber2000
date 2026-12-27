import test from "node:test";
import assert from "node:assert/strict";
import { youtubeId, captionTurns } from "../convex/youtube";
import { formatTurns } from "../convex/turns";

test("normalizes public video links and discards unrelated URL parameters", () => {
  for (const url of ["youtu.be/jNQXAC9IVRw?si=abc", "https://www.youtube.com/watch?v=jNQXAC9IVRw&t=4", "https://m.youtube.com/shorts/jNQXAC9IVRw", "https://youtube.com/live/jNQXAC9IVRw"]) {
    assert.equal(youtubeId(url), "jNQXAC9IVRw");
  }
});

test("rejects arbitrary hosts, channels and playlists", () => {
  for (const url of ["https://youtu.be.example.com/jNQXAC9IVRw", "https://youtube.com@evil.test/watch?v=jNQXAC9IVRw", "https://youtube.com/@channel", "https://youtube.com/playlist?list=abc", "file:///dev/null"]) {
    assert.equal(youtubeId(url), null);
  }
});

test("keeps caption times and punctuation without inventing speaker IDs", () => {
  const turns = captionTurns([
    {offset:1.2,duration:2,text:"Oi,\ncomo"},
    {offset:3.2,duration:2,text:"vai? &amp; você?"},
    {offset:18,duration:2,text:"Tudo bem!"},
  ]);
  assert.equal(turns.length, 2);
  assert.equal(turns[0].start, 1.2);
  assert.equal(formatTurns(turns,true), "[00:00:01] Oi, como vai? & você?\n\n[00:00:18] Tudo bem!");
});
