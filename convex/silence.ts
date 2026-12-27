"use node";

import { decoder as aac } from "@audio/decode-aac";
import { decoder as flac } from "@audio/decode-flac";
import { decoder as mp3 } from "@audio/decode-mp3";
import { decoder as opus } from "@audio/decode-opus";
import { decoder as vorbis } from "@audio/decode-vorbis";
import { decoder as wav } from "@audio/decode-wav";

const decoderFor = (type: string, bytes: Uint8Array) => {
  switch (type) {
    case "audio/mp4": return aac();
    case "audio/mpeg": return mp3();
    case "audio/flac": return flac();
    case "audio/wav": return wav();
    case "audio/ogg":
      return new TextDecoder().decode(bytes.subarray(0, 64)).includes("OpusHead")
        ? opus() : vorbis();
    default: throw new Error("Unknown audio format");
  }
};

// Count any sound (including noise) above -50 dBFS in 50 ms windows.
// Check all channels so a quiet channel cannot mask speech on the other.
const PEAK = 10 ** (-50 / 20);
export async function audibleSeconds(file: File, expectedSeconds: number) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const decoder = await decoderFor(file.type, bytes);
  let duration = 0;
  let audible = 0;
  function measure({ channelData, sampleRate }: {
    channelData: Float32Array[];
    sampleRate: number;
  }) {
    const frames = channelData[0]?.length ?? 0;
    if (!frames) return;
    if (!(sampleRate > 0)) throw new Error("Invalid sample rate");
    duration += frames / sampleRate;
    const step = Math.max(1, Math.round(sampleRate / 20));
    for (let i = 0; i < frames; i += step) {
      const end = Math.min(frames, i + step);
      if (channelData.some(channel => channel.subarray(i, end).some(x => Math.abs(x) > PEAK))) {
        audible += (end - i) / sampleRate;
      }
    }
  }
  try {
    // Keep decoded PCM out of memory between chunks.
    for (let i = 0; i < bytes.length; i += 32768) {
      measure(decoder.decode(bytes.subarray(i, i + 32768)));
    }
    if ("flush" in decoder) measure(decoder.flush());
    // Never interpret failed or partial decoding as silence.
    if (!duration || Math.abs(duration - expectedSeconds) > 0.5) return null;
    return audible;
  } finally {
    decoder.free();
  }
}
