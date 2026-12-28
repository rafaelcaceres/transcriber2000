"use node";

import { ElevenLabsClient, ElevenLabsError } from "@elevenlabs/elevenlabs-js";
import { v } from "convex/values";
import { action } from "./_generated/server";
import { requirePassword } from "./auth";

// Only expose the usage counters needed by the app, never the full subscription.
export const balance = action({
  args: { password: v.string() },
  returns: v.union(
    v.object({ limit: v.number(), used: v.number(), resetsAt: v.union(v.number(), v.null()) }),
    v.object({ error: v.string() })
  ),
  handler: async (_ctx, args) => {
    requirePassword(args.password);
    const apiKey = process.env.ELEVENLABS_API_KEY;
    if (!apiKey) return { error: "Chave da ElevenLabs ausente no Convex." };
    try {
      const client = new ElevenLabsClient({ apiKey });
      const subscription = await client.user.subscription.get({ timeoutInSeconds: 10, maxRetries: 0 });
      return {
        limit: subscription.characterLimit,
        used: subscription.characterCount,
        resetsAt: subscription.nextCharacterCountResetUnix
          ? subscription.nextCharacterCountResetUnix * 1000 : null,
      };
    } catch (error) {
      if (error instanceof ElevenLabsError && [401, 403].includes(error.statusCode ?? 0)) {
        return { error: "Verifique a chave e a permissão User → Read na ElevenLabs." };
      }
      return { error: "Não foi possível consultar os créditos agora." };
    }
  },
});
