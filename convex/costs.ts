// Snapshot the list rate at processing time. Workspace credits are a separate
// provider measurement and cannot be converted to dollars without the plan.
// https://elevenlabs.io/pricing/api
// https://developers.openai.com/api/docs/models/gpt-transcribe
export const SCRIBE_USD_PER_HOUR = 0.20;
export const GPT_USD_PER_HOUR = 0.27; // USD 0.0045 per minute
export const models = {
  scribe_v3: { name: "Scribe v3", provider: "ElevenLabs", rate: SCRIBE_USD_PER_HOUR },
  "gpt-transcribe": { name: "GPT-Transcribe", provider: "OpenAI", rate: GPT_USD_PER_HOUR },
};
export type Model = keyof typeof models;

export function reportedCredits(value: string | null) {
  if (!value?.trim()) return undefined;
  const credits = Number(value);
  return Number.isFinite(credits) && credits >= 0 ? credits : undefined;
}

export function estimateUsd(seconds: number | undefined, usdPerHour: number) {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return undefined;
  return seconds * usdPerHour / 3600;
}

// Weight by duration so short clips with rounded credit charges don't skew the rate.
export function creditRate(runs: readonly {
  model?: string;
  cost?: { seconds?: number; credits?: number };
}[]) {
  let credits = 0;
  let seconds = 0;
  for (const { model, cost } of runs) {
    if (model !== "scribe_v3" || !cost?.seconds || !cost.credits ||
        cost.seconds < 0 || cost.credits < 0) continue;
    seconds += cost.seconds;
    credits += cost.credits;
  }
  return seconds ? credits / seconds : undefined;
}

export function creditForecast(limit: number, used: number, rate?: number, duration?: number) {
  const remaining = Math.max(0, limit - used);
  const estimated = rate && duration && duration > 0 ? Math.round(duration * rate) : undefined;
  return {
    remaining,
    percent: limit > 0 ? used / limit * 100 : undefined,
    hours: rate ? remaining / rate / 3600 : undefined,
    estimated,
    after: estimated === undefined ? undefined : remaining - estimated,
  };
}
