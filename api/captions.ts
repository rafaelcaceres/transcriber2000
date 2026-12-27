import { metric } from "@vercel/functions";
import { publicCaptions } from "../shared/captions.js";
import { captionTurns } from "../convex/youtube.js";

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id");
  if (!id || !/^[\w-]{11}$/.test(id)) return new Response(null, { status: 400 });
  const started = performance.now();
  let outcome = "unavailable";
  try {
    const { segments, videoDetails } = await publicCaptions(id);
    const turns = captionTurns(segments);
    if (!turns.length) return new Response(null, { status: 204 });
    outcome = "found";
    return Response.json({
      title: videoDetails.title, seconds: videoDetails.lengthSeconds || turns[turns.length - 1].end, turns,
    });
  } catch {
    return new Response(null, { status: 204 });
  } finally {
    metric("captions.lookup", 1, { outcome });
    metric("captions.duration_ms", performance.now() - started);
  }
}
