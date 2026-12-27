export type Turn = { speaker: number; start: number; end: number; text: string };
type Word = { type: string; text: string; speakerId?: string; start?: number; end?: number };

export function groupWords(words: Word[]): Turn[] {
  const speakers = new Map<string, number>();
  const turns: Turn[] = [];
  let space = "";
  for (const word of words) {
    if (word.type === "spacing") {
      space = " ";
      continue;
    }
    if (word.type !== "word" || !word.text.trim()) continue;
    const { start, end, speakerId } = word;
    if (start == null || end == null || start < 0 || end < start) {
      throw new Error("Missing word timing");
    }
    if (speakerId && !speakers.has(speakerId)) speakers.set(speakerId, speakers.size + 1);
    const speaker = speakerId ? speakers.get(speakerId)! : 0;
    const prev = turns[turns.length - 1];
    if (!prev || prev.speaker !== speaker || start - prev.end > 3 ||
        (start - prev.start >= 45 && /[.!?]$/.test(prev.text))) {
      turns.push({ speaker, start, end, text: word.text });
    } else {
      prev.text += space + word.text;
      prev.end = Math.max(prev.end, end);
    }
    space = "";
  }
  return turns;
}

export function timestamp(seconds: number) {
  const s = Math.floor(seconds);
  const pad = (n: number) => String(n).padStart(2, "0");
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(pad).join(":");
}

export const speakerName = (id: number) => id ? `Speaker ${id}` : "Voz não identificada";

export const formatTurns = (turns: Turn[], captions = false) => turns.map(t =>
  `[${timestamp(t.start)}] ${captions ? "" : speakerName(t.speaker) + " — "}${t.text}`
).join("\n\n");
