"use node";

import { v } from "convex/values";
import { nativeCaptions } from "./supadata";
import { publicCaptions } from "../shared/captions.js";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { captionTurns, watchUrl } from "./youtube";

export const resolve = internalAction({
  args: { id: v.id("transcriptions"), videoId: v.string(), allowScribe: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { id, videoId, allowScribe }): Promise<null> => {
    const url = watchUrl(videoId);
    const title = fetch("https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent(url),
      {signal: AbortSignal.timeout(8000)})
      .then(async res => res.ok ? (await res.json()).title as string : undefined)
      .catch(() => undefined);
    const captions = await publicCaptions(videoId).catch(() => null);
    const direct = captionTurns(captions?.segments ?? []);
    const key = process.env.SUPADATA_API_KEY;
    const lookup = !direct.length && key ? await nativeCaptions(videoId, key) : null;
    const turns = lookup?.turns ?? direct;
    const last = turns[turns.length - 1];
    await ctx.runMutation(internal.transcriptions.resolveYoutube, {
      id, allowScribe, title: captions?.videoDetails?.title || await title,
      supadata: lookup?.usage, turns, seconds: captions?.videoDetails?.lengthSeconds || last?.end,
    });
    return null;
  },
});
