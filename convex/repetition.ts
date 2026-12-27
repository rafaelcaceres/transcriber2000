// Detection of the degenerate repetition loops in model output. Works on
// the period of the text rather than a regex, so the length of the repeated
// phrase doesn't matter (up to MAX_UNIT).

const MAX_UNIT = 400;
// A loop must cover at least this many characters, so natural emphasis
// ("não, não, não") is never flagged.
const MIN_SPAN = 120;

const minRepeats = (unit: number) => (unit >= 15 ? 4 : 8);

const isLoop = (unit: number, span: number) =>
  span >= MIN_SPAN && span >= unit * minRepeats(unit);

// Is the text currently ending in a loop? Cheap enough to run on every
// streamed chunk: a non-matching period is discarded after a few characters.
export const endsInLoop = (text: string): boolean => {
  const t = text.trimEnd();
  for (let unit = 1; unit <= MAX_UNIT && unit < t.length; unit++) {
    const needed = Math.max(MIN_SPAN, unit * minRepeats(unit)) - unit;
    let matched = 0;
    for (
      let i = t.length - 1;
      i >= unit && matched < needed && t[i] === t[i - unit];
      i--
    ) {
      matched++;
    }
    if (matched >= needed) return true;
  }
  return false;
};

// Earliest loop anywhere in the text, as [start, end) plus its unit length.
const findLoop = (text: string) => {
  let best: { start: number; end: number; unit: number } | null = null;
  for (let unit = 1; unit <= MAX_UNIT && unit < text.length; unit++) {
    let matched = 0;
    for (let i = unit; i <= text.length; i++) {
      if (i < text.length && text[i] === text[i - unit]) {
        matched++;
        continue;
      }
      if (matched > 0 && isLoop(unit, matched + unit)) {
        const start = i - matched - unit;
        // Strict "<" keeps the shortest unit when multiples of it also match.
        if (!best || start < best.start) best = { start, end: i, unit };
        break;
      }
      matched = 0;
    }
  }
  return best;
};

export const hasLoop = (text: string) => findLoop(text) !== null;

// Collapse every loop to a single copy of its phrase, keeping whatever real
// speech comes before and after it.
export const collapseLoops = (text: string): string => {
  let out = text;
  for (let loop = findLoop(out); loop; loop = findLoop(out)) {
    out = out.slice(0, loop.start + loop.unit) + out.slice(loop.end);
  }
  return out.trim();
};
