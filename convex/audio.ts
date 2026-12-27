"use node";

import {
  Mp4OutputFormat,
  ALL_FORMATS,
  BufferTarget,
  EncodedAudioPacketSource,
  EncodedPacketSink,
  FlacOutputFormat,
  Input,
  Mp3OutputFormat,
  OggOutputFormat,
  Output,
  UrlSource,
  WavOutputFormat,
} from "mediabunny";
import type { AudioCodec, InputAudioTrack } from "mediabunny";

// Cuts are made by copying the already-encoded packets into a new file: no
// ffmpeg, no re-encoding, and only the needed byte ranges are downloaded.

const outputFor = (codec: AudioCodec) => {
  if (codec === "mp3") {
    return { format: new Mp3OutputFormat(), mimeType: "audio/mpeg" };
  }
  if (codec === "aac") {
    return { format: new Mp4OutputFormat(), mimeType: "audio/mp4" };
  }
  if (codec === "opus" || codec === "vorbis") {
    return { format: new OggOutputFormat(), mimeType: "audio/ogg" };
  }
  if (codec === "flac") {
    return { format: new FlacOutputFormat(), mimeType: "audio/flac" };
  }
  const wav = new WavOutputFormat();
  if (wav.getSupportedAudioCodecs().includes(codec)) {
    return { format: wav, mimeType: "audio/wav" };
  }
  throw new Error(`Codec de áudio não suportado: ${codec}`);
};

const withAudioTrack = async <T>(
  url: string,
  fn: (track: InputAudioTrack) => Promise<T>
): Promise<T> => {
  const input = new Input({
    formats: ALL_FORMATS,
    source: new UrlSource(url, {
      // The library default retries forever, which would hang the action.
      getRetryDelay: (attempts) => (attempts >= 4 ? null : 2 ** attempts),
    }),
  });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw new Error("O arquivo não tem faixa de áudio");
    return await fn(track);
  } finally {
    input.dispose();
  }
};

export const getAudioDuration = (url: string) =>
  withAudioTrack(url, (track) => track.computeDuration());

// Keep some headroom under the API's 25 MB upload limit.
const MAX_BYTES = 24_000_000;
export class SegmentTooLarge extends Error {}

// Extract [startSec, endSec) of the audio track as a standalone file.
export const cutAudio = (url: string, startSec: number, endSec: number) =>
  withAudioTrack(url, async (track) => {
    const codec = await track.getCodec();
    const decoderConfig = await track.getDecoderConfig();
    if (!codec || !decoderConfig) {
      throw new Error("Codec de áudio não reconhecido");
    }
    const { format, mimeType } = outputFor(codec);
    const target = new BufferTarget();
    const output = new Output({ format, target });
    const source = new EncodedAudioPacketSource(codec);
    output.addAudioTrack(source);
    await output.start();

    const sink = new EncodedPacketSink(track);
    const first =
      (await sink.getPacket(startSec)) ?? (await sink.getFirstPacket());
    if (!first) throw new Error("A faixa de áudio está vazia");
    let bytes = 0;
    for await (const packet of sink.packets(first)) {
      if (packet.timestamp >= endSec) break;
      bytes += packet.data.byteLength;
      if (bytes > MAX_BYTES) throw new SegmentTooLarge("Trecho acima de 24 MB");
      await source.add(
        packet.clone({ timestamp: packet.timestamp - first.timestamp }),
        { decoderConfig }
      );
    }
    await output.finalize();
    if (!target.buffer) throw new Error("Falha ao cortar o áudio");
    if (target.buffer.byteLength > MAX_BYTES) {
      throw new SegmentTooLarge("Trecho acima de 24 MB");
    }
    const extension = codec === "aac" ? "m4a" : codec === "mp3" ? "mp3" : mimeType.slice(6);
    return new File([target.buffer], `audio.${extension}`, { type: mimeType });
  });
