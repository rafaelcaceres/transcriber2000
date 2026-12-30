import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

// A stretch of the audio whose transcription is known or suspected to be
// incomplete, even after retrying it in smaller pieces.
export const transcriptionWarning = v.object({
  startSec: v.number(),
  endSec: v.number(),
  reason: v.union(
    v.literal("loop"),
    v.literal("blocked"),
    v.literal("truncated"),
    // Too little text for the duration: missing speech, or just a long pause.
    v.literal("sparse")
  ),
});

export const transcriptionStatus = v.union(
  v.literal("uploading"),
  v.literal("processing"),
  v.literal("completed"),
  // Finished, but with `warnings`.
  v.literal("incomplete"),
  v.literal("error")
);

export const turn = v.object({
  speaker: v.number(), start: v.number(), end: v.number(), text: v.string(),
});

export const runCost = v.object({
  usdPerHour: v.number(),
  seconds: v.optional(v.number()),
  credits: v.optional(v.number()),
  retrySeconds: v.optional(v.number()),
});

export const transcriptionModel = v.union(v.literal("scribe_v3"), v.literal("gpt-transcribe"));

export const supadataUsage = v.object({
  credits: v.optional(v.number()),
  estimated: v.boolean(),
  status: v.union(v.literal("found"), v.literal("missing"), v.literal("failed")),
});

export default defineSchema({
  transcriptions: defineTable({
    fileName: v.string(),
    fileId: v.optional(v.id("_storage")),
    youtubeId: v.optional(v.string()),
    fromCaptions: v.optional(v.boolean()),
    supadata: v.optional(supadataUsage),
    mimeType: v.string(),
    // Audio length in seconds. Captured client-side, then replaced by the exact
    // length of the audio track once processing starts.
    durationSeconds: v.optional(v.number()),
    // Identifies the currently-owning processing chain. Each chained action
    // aborts if this no longer matches its own runId, so a duplicate chain
    // (e.g. a retried scheduled action) can't clobber the row.
    activeRunId: v.optional(v.string()),
    // Last sign of life from the processing chain; see failStalled.
    lastActivityAt: v.optional(v.number()),
    transcription: v.optional(v.string()),
    model: v.optional(transcriptionModel),
    cost: v.optional(runCost),
    turns: v.optional(v.array(turn)),
    // 0-100, reflects real upload/processing/streaming milestones.
    progress: v.optional(v.number()),
    // The stretch of audio being transcribed now.
    segmentStartSec: v.optional(v.number()),
    segmentEndSec: v.optional(v.number()),
    warnings: v.optional(v.array(transcriptionWarning)),
    // Legacy: no longer written, kept so existing rows still validate.
    windowIndex: v.optional(v.number()),
    windowCount: v.optional(v.number()),
    status: transcriptionStatus,
    errorMessage: v.optional(v.string()),
  }).index("by_fileId", ["fileId"]).index("by_youtubeId", ["youtubeId"]).index("by_status", ["status"]),
});
