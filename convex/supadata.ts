"use node";

import { reportedCredits } from "./costs";
import { captionTurns, watchUrl } from "./youtube";

export type Lookup = {
  credits?: number;
  estimated: boolean;
  status: "found" | "missing" | "failed";
};

type Chunk = { text: string; offset: number; duration: number };

export async function nativeCaptions(videoId: string, key: string) {
  const endpoint = "https://api.supadata.ai/v1/transcript";
  const params = new URLSearchParams({
    url: watchUrl(videoId), mode: "native", lang: "pt", text: "false",
  });
  const request = (url: string) => fetch(url, {
    headers: { "x-api-key": key }, redirect: "error", signal: AbortSignal.timeout(30000),
  });
  const usage: Lookup = { estimated: false, status: "failed" };
  const empty = { usage, turns: [] };
  try {
    const response = await request(endpoint + "?" + params);
    usage.credits = reportedCredits(response.headers.get("x-billable-requests"));
    if (response.status === 206) {
      usage.status = "missing";
      return empty;
    }
    if (!response.ok) return empty;
    let data = await response.json();
    if (response.status === 202) {
      usage.estimated = true;
      if (typeof data.jobId !== "string" || !/^[\w-]+$/.test(data.jobId)) return empty;
      const jobUrl = endpoint + "/" + data.jobId;
      const deadline = Date.now() + 150000;
      // Poll the existing job. Re-submitting the URL would spend another credit.
      while (Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 3000));
        const job = await request(jobUrl);
        if (job.status === 429) continue;
        if (!job.ok) return empty;
        data = await job.json();
        if (data.status === "failed") return empty;
        if (data.status === "completed") break;
      }
      if (data.status !== "completed") return empty;
    }
    if (!Array.isArray(data.content)) return empty;
    const turns = captionTurns(data.content.map((chunk: Chunk) => ({
      text: chunk.text, offset: chunk.offset / 1000, duration: chunk.duration / 1000,
    })));
    usage.status = turns.length ? "found" : "missing";
    return { usage, turns };
  } catch {
    return empty;
  }
}
