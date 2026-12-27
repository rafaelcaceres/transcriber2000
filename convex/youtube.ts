import { decodeHTML } from "entities";
import type { Turn } from "./turns";

export function youtubeId(input: string) {
  try {
    const value = input.trim();
    const url = new URL(/^https?:\/\//i.test(value) ? value : "https://" + value);
    if (url.username || url.password || url.port) return null;
    const host = url.hostname.replace(/^www\./, "");
    const [path, id] = url.pathname.slice(1).split("/");
    const video = host === "youtu.be" ? path :
      ["youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com"].includes(host)
        ? path === "watch" ? url.searchParams.get("v") :
          ["shorts", "embed", "live"].includes(path) ? id : null
        : null;
    return video && /^[\w-]{11}$/.test(video) ? video : null;
  } catch {
    return null;
  }
}

export const watchUrl = (id: string) => "https://www.youtube.com/watch?v=" + id;

export function captionTurns(segments: { offset: number; duration: number; text: string }[]) {
  const turns: Turn[] = [];
  for (const {offset, duration, text} of segments) {
    const clean = decodeHTML(text).replace(/\s+/g, " ").trim();
    if (!clean || !Number.isFinite(offset + duration) || offset < 0 || duration < 0) continue;
    const prev = turns[turns.length - 1];
    if (prev && offset - prev.end <= 2 && offset - prev.start < 15) {
      prev.text += " " + clean;
      prev.end = Math.max(prev.end, offset + duration);
    } else {
      turns.push({ start: offset, end: offset + duration, speaker: 0, text: clean });
    }
  }
  return turns;
}
