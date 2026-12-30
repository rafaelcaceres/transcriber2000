import { requirePassword } from "./auth";
import { youtubeId } from "./youtube";
import { formatTurns } from "./turns";
import { v } from "convex/values";
import { mutation, query, internalQuery, internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { transcriptionStatus, transcriptionWarning, turn, runCost, transcriptionModel, supadataUsage } from "./schema";

export const generateUploadUrl = mutation({
  args: { password: v.string() },
  handler: async (ctx, args) => {
    requirePassword(args.password);
    return await ctx.storage.generateUploadUrl();
  },
});

export const createTranscription = mutation({
  args: {
    password: v.string(),
    model: v.optional(transcriptionModel),
    fileName: v.string(),
    fileId: v.id("_storage"),
    mimeType: v.string(),
    durationSeconds: v.optional(v.number()),
  },
  returns: v.id("transcriptions"),
  handler: async (ctx, args) => {
    requirePassword(args.password);
    const model = args.model ?? "scribe_v3";
    const id = await ctx.db.insert("transcriptions", {
      fileName: args.fileName,
      fileId: args.fileId,
      mimeType: args.mimeType,
      durationSeconds: args.durationSeconds,
      status: "processing",
      model,
    });

    // Kick off transcription in the background so it survives the user
    // navigating away or closing the tab.
    if (model === "scribe_v3") {
      await ctx.scheduler.runAfter(0, internal.scribe.transcribe, { id, fileId: args.fileId });
    } else {
      await ctx.scheduler.runAfter(0, internal.transcribe.transcribeAudio, {
        transcriptionId: id, fileId: args.fileId, fileName: args.fileName,
        mimeType: args.mimeType, durationSeconds: args.durationSeconds,
      });
    }

    return id;
  },
});

export const finishScribe = internalMutation({
  args: {
    id: v.id("transcriptions"),
    turns: v.optional(v.array(turn)),
    cost: v.optional(runCost),
    durationSeconds: v.optional(v.number()),
    warnings: v.optional(v.array(transcriptionWarning)),
    errorMessage: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, { id, turns, durationSeconds, warnings, errorMessage, cost }) => {
    const row = await ctx.db.get(id);
    if (!row || row.status !== "processing" || row.model !== "scribe_v3") return null;
    if (cost) cost.seconds ??= durationSeconds ?? row.durationSeconds;
    if (!turns) {
      await ctx.db.patch(id, { status: "error", errorMessage, cost });
    } else {
      await ctx.db.patch(id, {
        turns, cost, durationSeconds: durationSeconds ?? row.durationSeconds,
        progress: 100, warnings, status: warnings?.length ? "incomplete" : "completed",
      });
    }
    return null;
  },
});

// A single action lives at most 10 minutes, and retries wait under a minute, so
// a row silent for longer than this has no action left working on it.
const STALLED_AFTER_MS = 15 * 60 * 1000;

// Convex doesn't re-run an action that crashes or times out, so its row would
// stay "processing" forever (and block new attempts at the same video).
export const failStalled = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const cutoff = Date.now() - STALLED_AFTER_MS;
    const rows = await ctx.db.query("transcriptions")
      .withIndex("by_status", q => q.eq("status", "processing")).take(50);
    for (const row of rows) {
      if ((row.lastActivityAt ?? row._creationTime) >= cutoff) continue;
      await ctx.db.patch(row._id, {
        status: "error",
        errorMessage: "A transcrição foi interrompida. Envie o arquivo ou o link novamente.",
      });
    }
    return null;
  },
});

export const updateTranscription = internalMutation({
  args: {
    id: v.id("transcriptions"),
    transcription: v.optional(v.string()),
    cost: v.optional(runCost),
    progress: v.optional(v.number()),
    durationSeconds: v.optional(v.number()),
    segmentStartSec: v.optional(v.number()),
    segmentEndSec: v.optional(v.number()),
    warnings: v.optional(v.array(transcriptionWarning)),
    status: transcriptionStatus,
    errorMessage: v.optional(v.string()),
    activeRunId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { id, ...updates } = args;
    await ctx.db.patch(id, { ...updates, lastActivityAt: Date.now() });
  },
});

// Lightweight read of the fields the processing chain uses to decide whether it
// still owns the row (cheaper than getTranscription, which also signs a URL).
export const getControl = internalQuery({
  args: { id: v.id("transcriptions") },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row) return null;
    return { status: row.status, activeRunId: row.activeRunId };
  },
});

export const getTranscription = query({
  args: { password: v.string(), id: v.id("transcriptions") },
  handler: async (ctx, args) => {
    requirePassword(args.password);
    const transcription = await ctx.db.get(args.id);
    if (!transcription) return null;

    const fileUrl = transcription.fileId ? await ctx.storage.getUrl(transcription.fileId) : null;
    return { ...transcription, fileUrl, transcription: transcription.turns ? formatTurns(transcription.turns, transcription.fromCaptions) : transcription.transcription };
  },
});

export const listTranscriptions = query({
  args: { password: v.string() },
  handler: async (ctx, args) => {
    requirePassword(args.password);
    const rows = await ctx.db
      .query("transcriptions")
      .order("desc")
      .take(20);
    return rows.map(({ _id, _creationTime, status, fileName, cost, model, fromCaptions, supadata }) =>
      ({ _id, _creationTime, status, fileName, cost, model, fromCaptions, supadata }));
  },
});

export const deleteTranscription = mutation({
  args: { password: v.string(), id: v.id("transcriptions") },
  handler: async (ctx, args) => {
    requirePassword(args.password);
    const transcription = await ctx.db.get(args.id);
    if (transcription) {
      await ctx.db.delete(args.id);
      if (!transcription.fileId) return;
      const other = await ctx.db.query("transcriptions")
        .withIndex("by_fileId", q => q.eq("fileId", transcription.fileId)).first();
      if (!other) await ctx.storage.delete(transcription.fileId);
    }
  },
});

export const createYoutube = mutation({
  args: {
    password: v.string(), url: v.string(), allowScribe: v.boolean(),
    captions: v.optional(v.object({title: v.string(), seconds: v.number(), turns: v.array(turn)})),
  },
  returns: v.id("transcriptions"),
  handler: async (ctx, {password, url, allowScribe, captions}) => {
    requirePassword(password);
    const videoId = youtubeId(url);
    if (!videoId) throw new Error("Link do YouTube inválido.");
    const previous = await ctx.db.query("transcriptions")
      .withIndex("by_youtubeId", q => q.eq("youtubeId", videoId)).order("desc").first();
    if (previous && (previous.status === "completed" || previous.status === "processing")) {
      return previous._id;
    }
    if (captions?.turns.length) {
      const {title, turns, seconds} = captions;
      if (!(seconds > 0 && Number.isFinite(seconds)) ||
          turns.some(t => t.speaker !== 0 || !(t.start >= 0 && t.end >= t.start && Number.isFinite(t.end)))) {
        throw new Error("Legendas inválidas.");
      }
      return ctx.db.insert("transcriptions", {
        youtubeId: videoId, fileName: title.slice(0, 300), mimeType: "YouTube",
        turns, durationSeconds: seconds, fromCaptions: true, status: "completed",
        progress: 100, cost: {seconds, usdPerHour: 0, credits: 0},
      });
    }
    const id = await ctx.db.insert("transcriptions", {
      fileName: "YouTube · " + videoId, mimeType: "YouTube", youtubeId: videoId, status: "processing",
    });
    await ctx.scheduler.runAfter(0, internal.youtubeActions.resolve, {id, videoId, allowScribe});
    return id;
  },
});

export const resolveYoutube = internalMutation({
  args: {
    id: v.id("transcriptions"), title: v.optional(v.string()), turns: v.array(turn),
    seconds: v.optional(v.number()), allowScribe: v.boolean(), supadata: v.optional(supadataUsage),
  },
  returns: v.null(),
  handler: async (ctx, {id, title, turns, seconds, allowScribe, supadata}) => {
    const row = await ctx.db.get(id);
    if (!row?.youtubeId || row.status !== "processing" || row.model) return null;
    const fileName = title || row.fileName;
    if (supadata) await ctx.db.patch(id, {supadata});
    if (turns.length) {
      await ctx.db.patch(id, {
        fileName, turns, fromCaptions: true, durationSeconds: seconds,
        status: "completed", progress: 100, cost: {seconds, usdPerHour: 0, credits: 0},
      });
    } else if (allowScribe) {
      await ctx.db.patch(id, {fileName, model: "scribe_v3", lastActivityAt: Date.now()});
      await ctx.scheduler.runAfter(0, internal.scribe.transcribe, {id, videoId: row.youtubeId});
    } else {
      await ctx.db.patch(id, {fileName, status: "error",
        errorMessage: supadata?.status === "failed" ? "Não foi possível consultar a Supadata. Tente novamente mais tarde." : "Não consegui acessar as legendas. Cole o link novamente com o Scribe ativado para transcrever o áudio."});
    }
    return null;
  },
});
