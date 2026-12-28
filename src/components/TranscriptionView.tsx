import { usePassword } from "../lib/password";
import { models } from "../../convex/costs";
import { RunCost } from "./RunCosts";
import { SpeakerTranscript } from "./SpeakerTranscript";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Copy, Download, CheckCircle, XCircle, ArrowLeft } from "lucide-react";
import { WaveformIcon } from "./WaveformIcon";
import { ProgressBar } from "./ProgressBar";

const clock = (totalSeconds: number) => {
  const s = Math.round(totalSeconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
};

function stageLabel(t: {
  segmentStartSec?: number;
  segmentEndSec?: number;
  durationSeconds?: number;
}) {
  if (t.segmentStartSec === undefined || t.segmentEndSec === undefined) {
    return "Preparando áudio...";
  }
  const of = t.durationSeconds ? ` de ${clock(t.durationSeconds)}` : "";
  return `${clock(t.segmentStartSec)}–${clock(t.segmentEndSec)}${of}`;
}

const WARNING_LABELS = {
  loop: "o modelo entrou em repetição",
  blocked: "bloqueado pelo modelo",
  truncated: "resposta interrompida",
  sparse: "pouca fala para a duração (pode ser só uma pausa)",
};

// Keeps a scroll container pinned to the bottom as content grows, like a
// terminal. Scrolling up pauses it; scrolling back to the bottom resumes.
function useStickToBottom(dep: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    const el = ref.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [dep]);

  const onScroll = () => {
    const el = ref.current;
    if (!el) return;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
  };

  return { ref, onScroll };
}

interface TranscriptionViewProps {
  transcriptionId: Id<"transcriptions">;
  onBack: () => void;
}

export function TranscriptionView({ transcriptionId, onBack }: TranscriptionViewProps) {
  const password = usePassword();
  const transcription = useQuery(api.transcriptions.getTranscription, {
    password,
    id: transcriptionId,
  });
  const [copied, setCopied] = useState(false);
  const { ref: terminalRef, onScroll } = useStickToBottom(transcription?.transcription);

  const handleCopy = async () => {
    if (transcription?.transcription) {
      await navigator.clipboard.writeText(transcription.transcription);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownload = () => {
    if (transcription?.transcription) {
      const blob = new Blob([transcription.transcription], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${transcription.fileName.replace(/\.[^/.]+$/, "")}_transcricao.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
  };

  if (!transcription) {
    return (
      <div className="bg-surface border border-border rounded-xl p-14 text-center animate-fade-in">
        <div className="flex justify-center mb-6">
          <WaveformIcon animate />
        </div>
        <div className="text-sm font-mono text-muted">Carregando...</div>
      </div>
    );
  }

  const spoken = transcription.turns?.map(t => t.text).join(" ") ?? transcription.transcription ?? "";
  return (
    <div className="space-y-10 animate-fade-in">
      {/* Header */}
      <div className="flex items-center gap-5">
        <button
          onClick={onBack}
          className="p-3 rounded-lg border border-border text-muted hover:text-text hover:border-border-hover transition-all cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="flex-1 min-w-0">
          <h2 className="text-2xl font-medium text-text truncate">
            {transcription.fileName}
          </h2>
          <div className="text-sm font-mono text-muted mt-1.5">
            {transcription.mimeType}{transcription.fromCaptions && " · Legendas do vídeo"}{transcription.model && " · " + models[transcription.model].name}
          </div>
        </div>
      </div>

      <RunCost run={transcription} />

      {/* Processing state */}
      {transcription.status === "processing" && (
        <div className="bg-surface border border-border rounded-2xl p-12 animate-fade-in">
          <div className="flex justify-center mb-8">
            <WaveformIcon animate />
          </div>
          <div className="max-w-md mx-auto">
            {transcription.youtubeId && !transcription.model ? (
              <p className="text-center text-accent">Buscando legendas do YouTube…</p>
            ) : transcription.model === "scribe_v3" ? (
              <p className="text-center text-accent">Transcrevendo e identificando locutores…</p>
            ) : <ProgressBar
              value={transcription.progress ?? 0}
              label={stageLabel(transcription)}
            />}
            <div className="text-sm font-mono text-muted/40 mt-5 text-center">
              Áudios longos podem levar alguns minutos. Pode fechar a aba — a
              transcrição continua em segundo plano.
            </div>
          </div>

          {/* Live preview of the transcript as it streams in, terminal-style */}
          {transcription.transcription && (
            <div className="mt-10 pt-8 border-t border-border">
              <div
                ref={terminalRef}
                onScroll={onScroll}
                className="h-80 overflow-y-auto rounded-lg bg-black/30 border border-border px-5 py-4 font-mono text-[13px] leading-6 text-text-secondary/80 whitespace-pre-wrap"
              >
                {transcription.transcription}
                <span className="inline-block w-2 h-4 ml-0.5 -mb-0.5 bg-accent animate-pulse" />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Finished, but some stretches may be missing */}
      {transcription.status === "incomplete" && (
        <div className="bg-yellow-400/8 border border-yellow-400/20 rounded-2xl px-8 py-6 animate-fade-in">
          <div className="flex items-center gap-3 text-base font-medium text-yellow-400">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            Transcrição possivelmente incompleta
          </div>
          <ul className="mt-4 space-y-1.5 text-sm font-mono text-text-secondary">
            {transcription.warnings?.map((w) => (
              <li key={w.startSec}>
                {clock(w.startSec)}–{clock(w.endSec)} · {WARNING_LABELS[w.reason]}
              </li>
            ))}
          </ul>
        </div>
      )}

      {transcription.status === "completed" && !transcription.transcription && (
        <p className="text-text-secondary">Nenhuma fala detectada no áudio.</p>
      )}

      {/* Completed */}
      {(transcription.status === "completed" ||
        transcription.status === "incomplete") &&
        transcription.transcription && (
        <div className="bg-surface border border-border rounded-2xl overflow-clip">
          {/* Transcript header */}
          <div className="flex flex-wrap gap-3 items-center justify-between px-5 sm:px-8 py-6 border-b border-border">
            <div className="flex items-center gap-3 text-sm font-mono text-accent uppercase tracking-widest">
              <div className="w-2.5 h-2.5 bg-accent rounded-full" />
              Transcrição
            </div>
            <div className="flex gap-3">
              <button
                onClick={handleCopy}
                className="flex items-center gap-2.5 text-sm font-mono px-5 py-2.5 rounded-lg border border-border text-muted hover:border-accent/30 hover:text-accent transition-all cursor-pointer"
              >
                {copied ? (
                  <CheckCircle className="w-4 h-4 text-accent" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                {copied ? "copiado" : "copiar"}
              </button>
              <button
                onClick={handleDownload}
                className="flex items-center gap-2.5 text-sm font-mono px-5 py-2.5 rounded-lg border border-border text-muted hover:border-accent/30 hover:text-accent transition-all cursor-pointer"
              >
                <Download className="w-4 h-4" />
                download
              </button>
            </div>
          </div>

          {/* Transcript body */}
          {transcription.turns?.length ? (
            <SpeakerTranscript key={transcriptionId} turns={transcription.turns} url={transcription.fileUrl} videoId={transcription.youtubeId} captions={transcription.fromCaptions} />
          ) : <div className="p-10">
            <p className="text-base leading-8 text-text-secondary whitespace-pre-wrap font-light">
              {transcription.transcription}
            </p>
          </div>}

          {/* Word count footer */}
          <div className="px-10 py-5 border-t border-border">
            <span className="text-xs font-mono text-muted">
              {spoken.trim().split(/\s+/).length} palavras ·{" "}
              {spoken.length} caracteres
            </span>
          </div>
        </div>
      )}

      {/* Error state */}
      {transcription.status === "error" && (
        <div className="bg-error/8 border border-error/20 rounded-2xl p-14 text-center animate-fade-in">
          <XCircle className="w-10 h-10 text-error mx-auto mb-5" />
          <div className="text-base font-medium text-error">Falha na transcrição</div>
          {transcription.errorMessage && (
            <div className="text-sm font-mono text-muted mt-4">
              {transcription.errorMessage}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
