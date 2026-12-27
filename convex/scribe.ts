"use node";

import { ElevenLabsClient, ElevenLabsError } from "@elevenlabs/elevenlabs-js";
import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { reportedCredits, SCRIBE_USD_PER_HOUR } from "./costs";
import { groupWords } from "./turns";
import { hasLoop } from "./repetition";

export const transcribe = internalAction({
  args: { id: v.id("transcriptions"), fileId: v.optional(v.id("_storage")), videoId: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { id, fileId, videoId }): Promise<null> => {
    const apiKey = process.env.ELEVENLABS_API_KEY;
    const sourceUrl = videoId ? "https://youtu.be/" + videoId : fileId ? await ctx.storage.getUrl(fileId) : null;
    let cost: { usdPerHour: number; credits?: number; seconds?: number } | undefined;
    const fail = (errorMessage: string) => ctx.runMutation(
      internal.transcriptions.finishScribe, { id, errorMessage, cost }
    );
    if (!apiKey) return await fail("Configure ELEVENLABS_API_KEY no Convex.");
    if (!sourceUrl) return await fail("Gravação indisponível.");
    try {
      // One recording per request keeps speaker IDs stable across the session.
      const client = new ElevenLabsClient({ apiKey });
      const { data: result, rawResponse } = await client.speechToText.convert({
        modelId: "scribe_v3",
        sourceUrl,
        diarize: true,
        timestampsGranularity: "word",
        tagAudioEvents: false,
      }, { timeoutInSeconds: 540, maxRetries: 0 }).withRawResponse();
      cost = {
        usdPerHour: SCRIBE_USD_PER_HOUR,
        credits: reportedCredits(rawResponse.headers.get("character-cost")),
        seconds: "audioDurationSecs" in result ? result.audioDurationSecs : undefined,
      };
      if (!("words" in result)) return await fail("Resposta inesperada do Scribe.");
      const turns = groupWords(result.words);
      if (result.text.trim() && !turns.length) return await fail("A resposta não contém horários.");
      const warnings = turns.filter(t => hasLoop(t.text)).map(t => ({
        startSec: t.start, endSec: t.end, reason: "loop" as const,
      }));
      await ctx.runMutation(internal.transcriptions.finishScribe, {
        id, turns, durationSeconds: result.audioDurationSecs, warnings, cost,
      });
    } catch (err) {
      const status = err instanceof ElevenLabsError ? err.statusCode : undefined;
      await fail(status === 401 || status === 403
        ? "Verifique a chave da ElevenLabs, a permissão Speech to Text e o saldo."
        : videoId ? "O Scribe não conseguiu transcrever este link. Verifique se o vídeo está disponível publicamente."
        : `Falha ao transcrever com o Scribe v3${status ? " (HTTP " + status + ")" : ""}.`);
    }
    return null;
  },
});
