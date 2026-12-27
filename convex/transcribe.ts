"use node";

import { v } from "convex/values";
import type { Infer } from "convex/values";
import { internalAction } from "./_generated/server";
import type { ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { randomUUID } from "node:crypto";
import OpenAI from "openai";
import { cutAudio, getAudioDuration, SegmentTooLarge } from "./audio";
import { collapseLoops, endsInLoop, hasLoop } from "./repetition";
import { audibleSeconds } from "./silence";
import { GPT_USD_PER_HOUR } from "./costs";
import { transcriptionWarning } from "./schema";

// The pipeline is split across small chained actions so that no single action
// runs near the Convex limits (10 min wall-clock, 512 MiB RAM):
//
//   transcribeAudio   -> measure the audio and plan the segments
//   transcribeSegment -> cut ONE segment out of the audio, transcribe it, then
//                        chain the next one (or its two halves, if it failed)
//
// Each step carries a runId and aborts if it no longer owns the row, so a
// duplicate chain (e.g. a retried scheduled action) can't clobber the output.

const SEGMENT_SECONDS = 10 * 60;
// A failed segment is halved and retried until its halves would be shorter
// than this (10 min -> 5 -> 2.5).
const MIN_SEGMENT_SECONDS = 2 * 60;
// Normal speech yields ~13-25 chars/s. Well below that, speech is missing (or
// the audio really is mostly silent).
const MIN_CHARS_PER_SECOND = 6;
// Too short to judge density: a closing pause would look like missing speech.
const MIN_SECONDS_TO_JUDGE_DENSITY = 60;
// Drives the in-segment progress estimate only.
const TYPICAL_CHARS_PER_SECOND = 16;
// Retries of one segment after an API/network error, with growing delays.
const MAX_API_RETRIES = 4;
const REQUEST_TIMEOUT_MS = 3 * 60 * 1000;

const segmentValidator = v.object({ startSec: v.number(), endSec: v.number() });
type Segment = Infer<typeof segmentValidator>;
type Warning = Infer<typeof transcriptionWarning>;
type Problem = Warning["reason"];

export const transcribeAudio = internalAction({
  args: {
    transcriptionId: v.id("transcriptions"),
    fileId: v.id("_storage"),
    fileName: v.string(),
    mimeType: v.string(),
    durationSeconds: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    if (!process.env.OPENAI_API_KEY) {
      await fail(ctx, args.transcriptionId, "Configure OPENAI_API_KEY no Convex.");
      return;
    }

    const runId = randomUUID();
    try {
      // Claim the row for this run and reset any prior partial output / error.
      await ctx.runMutation(internal.transcriptions.updateTranscription, {
        id: args.transcriptionId,
        status: "processing",
        progress: 2,
        transcription: "",
        errorMessage: "",
        warnings: [],
        activeRunId: runId,
      });

      const fileUrl = await ctx.storage.getUrl(args.fileId);
      if (!fileUrl) throw new Error("File not found in storage");

      // Measured from the audio track itself: the browser's value may be
      // missing, or include video that outlasts the audio.
      const durationSeconds = await getAudioDuration(fileUrl);
      const segments = planSegments(durationSeconds);
      if (segments.length === 0) throw new Error("O áudio está vazio");

      await ctx.runMutation(internal.transcriptions.updateTranscription, {
        id: args.transcriptionId,
        status: "processing",
        progress: PROGRESS_START,
        durationSeconds,
      });
      await ctx.scheduler.runAfter(0, internal.transcribe.transcribeSegment, {
        transcriptionId: args.transcriptionId,
        runId,
        fileUrl,
        durationSeconds,
        segments,
        accumulated: "",
        warnings: [],
        apiRetries: 0,
      });
    } catch (error) {
      console.error("Transcription setup error:", error);
      await fail(ctx, args.transcriptionId, errorMessage(error));
    }
  },
});

// Transcribe the first segment of the queue and chain the rest. The transcript
// is carried forward in `accumulated` (scheduler args), so a stale read or
// duplicate chain can't truncate it.
export const transcribeSegment = internalAction({
  args: {
    transcriptionId: v.id("transcriptions"),
    runId: v.string(),
    fileUrl: v.string(),
    durationSeconds: v.number(),
    segments: v.array(segmentValidator),
    accumulated: v.string(),
    warnings: v.array(transcriptionWarning),
    apiRetries: v.number(),
    retrySeconds: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      await fail(ctx, args.transcriptionId, "Configure OPENAI_API_KEY no Convex.");
      return;
    }
    if (await superseded(ctx, args.transcriptionId, args.runId)) return;

    const [segment, ...rest] = args.segments;
    const seconds = segment.endSec - segment.startSec;
    let retrySeconds = args.retrySeconds ?? 0;
    const prefix = args.accumulated ? args.accumulated + "\n\n" : "";
    const progressAt = (sec: number) =>
      PROGRESS_START + (sec / args.durationSeconds) * (99 - PROGRESS_START);

    try {
      // Also drops the discarded partial text of a segment being retried.
      await ctx.runMutation(internal.transcriptions.updateTranscription, {
        id: args.transcriptionId,
        status: "processing",
        progress: Math.round(progressAt(segment.startSec)),
        segmentStartSec: segment.startSec,
        segmentEndSec: segment.endSec,
        transcription: args.accumulated,
      });

      const report = makeProgressReporter(ctx, args.transcriptionId);
      const onText = (text: string) => {
        const expected = seconds * TYPICAL_CHARS_PER_SECOND;
        const done = Math.min(0.95, text.length / expected) * seconds;
        return report(progressAt(segment.startSec + done), prefix + text);
      };

      const canSplit = seconds / 2 >= MIN_SEGMENT_SECONDS;
      const split = async () => {
        const middle = segment.startSec + seconds / 2;
        await ctx.scheduler.runAfter(0, internal.transcribe.transcribeSegment, {
          ...args,
          retrySeconds,
          segments: [
            { startSec: segment.startSec, endSec: middle },
            { startSec: middle, endSec: segment.endSec },
            ...rest,
          ],
          apiRetries: 0,
        });
      };

      let result;
      try {
        const file = await cutAudio(args.fileUrl, segment.startSec, segment.endSec);
        // The scheduler owns retries, including backoff across action invocations.
        const client = new OpenAI({ apiKey, maxRetries: 0, timeout: REQUEST_TIMEOUT_MS });
        // Decode only suspicious segments and reuse the measurement on retry.
        let audible: number | null | undefined;
        const attempt = async () => {
          const output = await generate(client, file, seconds, onText);
          if (output.problem !== "sparse") return output;
          if (audible === undefined) {
            audible = await audibleSeconds(file, seconds).catch(() => null);
          }
          if (audible === null) return output;
          if (audible === 0) return { text: "", problem: null };
          // Short greetings can be slow, with incidental sounds between words.
          const minRate = audible <= 10 ? 3 : MIN_CHARS_PER_SECOND;
          return output.text.length >= audible * minRate
            ? { text: output.text, problem: null }
            : output;
        };
        result = await attempt();
        if (result.problem && canSplit) {
          // Count the first pass before reprocessing both halves.
          retrySeconds += seconds;
          return await split();
        }
        if (result.problem) {
          const retry = await attempt();
          retrySeconds += seconds;
          if (!retry.problem ||
              collapseLoops(retry.text).length > collapseLoops(result.text).length) {
            result = retry;
          }
        }
      } catch (error) {
        // Size limits also apply to short, uncompressed recordings.
        if (seconds > 1 && (error instanceof SegmentTooLarge ||
            (error instanceof OpenAI.APIError && error.status === 413))) {
          return await split();
        }
        throw error;
      }

      const { text, problem } = result;
      const warnings = problem
        ? [...args.warnings, { ...segment, reason: problem }]
        : args.warnings;
      const finalText = problem ? annotate(text, segment, problem) : text;
      const accumulated = finalText ? prefix + finalText : args.accumulated;

      if (rest.length > 0) {
        await ctx.scheduler.runAfter(0, internal.transcribe.transcribeSegment, {
          ...args,
          retrySeconds,
          segments: rest,
          accumulated,
          warnings,
          apiRetries: 0,
        });
        return;
      }

      if (!accumulated.trim() && warnings.length > 0) {
        await fail(ctx, args.transcriptionId, "Nenhuma fala encontrada no áudio");
        return;
      }
      await ctx.runMutation(internal.transcriptions.updateTranscription, {
        id: args.transcriptionId,
        transcription: accumulated,
        warnings,
        progress: 100,
        cost: { usdPerHour: GPT_USD_PER_HOUR, seconds: args.durationSeconds, retrySeconds },
        status: warnings.length > 0 ? "incomplete" : "completed",
      });
    } catch (error) {
      console.error("Transcription segment error:", errorMessage(error));
      if (isRetryable(error) && args.apiRetries < MAX_API_RETRIES) {
        const delayMs = 5000 * 2 ** args.apiRetries; // 5s, 10s, 20s, 40s
        await ctx.scheduler.runAfter(
          delayMs,
          internal.transcribe.transcribeSegment,
          { ...args, apiRetries: args.apiRetries + 1 }
        );
        return;
      }
      await fail(ctx, args.transcriptionId, errorMessage(error));
    }
  },
});

const PROGRESS_START = 5;

// Equal slices of at most SEGMENT_SECONDS, so there is no tiny leftover.
const planSegments = (durationSeconds: number): Segment[] => {
  const count = Math.ceil(durationSeconds / SEGMENT_SECONDS);
  const size = durationSeconds / count;
  return Array.from({ length: count }, (_, i) => ({
    startSec: i * size,
    endSec: i === count - 1 ? durationSeconds : (i + 1) * size,
  }));
};

const generate = async (
  client: OpenAI,
  file: File,
  seconds: number,
  onText: (text: string) => Promise<void>
): Promise<{ text: string; problem: Problem | null }> => {
  const stream = await client.audio.transcriptions.create(
    { model: "gpt-transcribe", file, stream: true },
    { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }
  );
  let raw = "";
  let complete = false;
  for await (const event of stream) {
    if (event.type === "transcript.text.done") {
      // The final event contains the entire transcript, including prior deltas.
      raw = event.text;
      complete = true;
      break;
    }
    if (event.type !== "transcript.text.delta") continue;
    raw += event.delta;
    if (endsInLoop(raw)) break;
    await onText(raw);
  }

  const text = raw.trim();
  const problem = ((): Problem | null => {
    if (hasLoop(text)) return "loop";
    if (!complete) return "truncated";
    if (
      !text || (seconds >= MIN_SECONDS_TO_JUDGE_DENSITY &&
      text.length / seconds < MIN_CHARS_PER_SECOND)
    ) {
      return "sparse";
    }
    return null;
  })();
  return { text, problem };
};

// Leave a visible marker in the text where it can't be trusted. A "sparse"
// segment with some text gets one too: silence may yield invented speech.
const annotate = (text: string, segment: Segment, problem: Problem) => {
  const range = `${clock(segment.startSec)}–${clock(segment.endSec)}`;
  if (problem === "sparse") {
    return text && `[⚠ Pouca fala entre ${range}: confira este trecho]\n${text}`;
  }
  return `${collapseLoops(text)}\n[⚠ Transcrição incompleta entre ${range}]`.trim();
};

const clock = (totalSeconds: number) => {
  const s = Math.round(totalSeconds);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
};

// Client errors (bad key, bad request) won't fix themselves; timeouts, rate
// limits, server errors and network failures might.
const isRetryable = (error: unknown) => {
  if (error instanceof SegmentTooLarge) return false;
  if (!(error instanceof OpenAI.APIError)) return true;
  if (error.code === "insufficient_quota") return false;
  const status = error.status;
  return !status || status === 408 || status === 409 || status === 429 || status >= 500;
};

// Provider messages can include parts of the API key. Never store them in a row.
const errorMessage = (error: unknown) => {
  if (error instanceof OpenAI.APIError) {
    if (error.status === 401) return "Verifique a OPENAI_API_KEY no Convex.";
    if (error.code === "insufficient_quota") return "Saldo ou cota da OpenAI esgotados.";
    return error.status
      ? `Falha na transcrição pela OpenAI (HTTP ${error.status}).`
      : "Falha de conexão com a OpenAI.";
  }
  return error instanceof Error ? error.message : "Erro ao transcrever áudio";
};

const fail = async (
  ctx: ActionCtx,
  id: Id<"transcriptions">,
  message: string
) => {
  await ctx.runMutation(internal.transcriptions.updateTranscription, {
    id,
    status: "error",
    errorMessage: message,
  });
};

// True if this chain no longer owns the row (a newer run took over, the row was
// deleted, or it already finished). A superseded chain must stop quietly.
const superseded = async (
  ctx: ActionCtx,
  id: Id<"transcriptions">,
  runId: string
) => {
  const ctrl = await ctx.runQuery(internal.transcriptions.getControl, { id });
  return ctrl?.status !== "processing" || ctrl.activeRunId !== runId;
};

// Returns a function that writes progress and the partial transcript, throttled
// so streaming doesn't trigger a write storm.
const makeProgressReporter = (ctx: ActionCtx, id: Id<"transcriptions">) => {
  let lastWrite = 0;
  return async (progress: number, transcription: string) => {
    const now = Date.now();
    if (now - lastWrite < 350) return;
    lastWrite = now;
    await ctx.runMutation(internal.transcriptions.updateTranscription, {
      id,
      status: "processing",
      progress: Math.min(99, Math.round(progress)),
      transcription,
    });
  };
};
