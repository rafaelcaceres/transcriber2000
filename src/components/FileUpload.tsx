import { usePassword } from "../lib/password";
import { CreditBalance } from "./CreditBalance";
import { estimateUsd, models, type Model } from "../../convex/costs";
import { timestamp } from "../../convex/turns";
import { formatUSD } from "../lib/formatUSD";
import { useState, useCallback, useRef } from "react";
import { useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { cn } from "@/lib/utils";
import { WaveformIcon } from "./WaveformIcon";
import { ProgressBar } from "./ProgressBar";

// POST the file with real upload progress (fetch can't report this).
function uploadWithProgress(
  url: string,
  file: File,
  onProgress: (fraction: number) => void
): Promise<{ storageId: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.setRequestHeader("Content-Type", file.type);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(JSON.parse(xhr.responseText));
      } else {
        reject(new Error("Upload falhou"));
      }
    };
    xhr.onerror = () => reject(new Error("Upload falhou"));
    xhr.send(file);
  });
}

// Only read local metadata before the user confirms the upload.
function getMediaDuration(file: File): Promise<number | undefined> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement(
      file.type.startsWith("video/") ? "video" : "audio"
    );
    el.preload = "metadata";
    const timer = setTimeout(() => done(undefined), 8000);
    const done = (value: number | undefined) => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(value);
    };
    el.onloadedmetadata = () =>
      done(Number.isFinite(el.duration) && el.duration > 0 ? el.duration : undefined);
    el.onerror = () => done(undefined);
    el.src = url;
  });
}

interface FileUploadProps {
  onUploadComplete: (transcriptionId: string) => void;
}

const ACCEPTED_TYPES = [
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/webm",
  "audio/ogg",
  "audio/flac",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "video/mp4",
  "video/webm",
];

const FORMAT_TAGS = ["MP3", "WAV", "OGG", "WEBM", "MP4", "FLAC"];

function formatSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function FileUpload({ onUploadComplete }: FileUploadProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [model, setModel] = useState<Model>("scribe_v3");
  const [duration, setDuration] = useState<number | undefined>();
  const [reading, setReading] = useState(false);
  const selection = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const password = usePassword();
  const generateUploadUrl = useMutation(api.transcriptions.generateUploadUrl);
  const createTranscription = useMutation(api.transcriptions.createTranscription);

  const selectFile = useCallback(
    async (file: File) => {
      setError(null);

      if (!ACCEPTED_TYPES.includes(file.type)) {
        setError("Formato não suportado. Use MP3, WAV, OGG, WEBM, MP4 ou FLAC.");
        return;
      }

      const version = ++selection.current;
      setSelectedFile(file);
      setDuration(undefined);
      setReading(true);
      const seconds = await getMediaDuration(file);
      if (selection.current !== version) return;
      setDuration(seconds);
      setReading(false);
    }, []
  );

  async function handleUpload() {
      const file = selectedFile;
      if (!file || reading || isUploading) return;
      setError(null);
      setUploadProgress(0);
      setIsUploading(true);

      try {
        const uploadUrl = await generateUploadUrl({ password });

        const { storageId } = await uploadWithProgress(uploadUrl, file, (f) =>
          setUploadProgress(f * 100)
        );

        const transcriptionId = await createTranscription({
          password,
          fileName: file.name,
          fileId: storageId as Id<"_storage">,
          mimeType: file.type,
          durationSeconds: duration,
          model,
        });

        onUploadComplete(transcriptionId);
      } catch (err) {
        console.error("Upload error:", err);
        setError("Falha no upload. Tente novamente.");
      } finally {
        setIsUploading(false);
      }
  }

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      const file = e.dataTransfer.files[0];
      if (file) selectFile(file);
    },
    [selectFile]
  );

  if (isUploading && selectedFile) {
    const done = uploadProgress >= 100;
    return (
      <div className="bg-surface border border-border rounded-xl p-14 animate-fade-in">
        <div className="flex justify-center mb-8">
          <WaveformIcon animate />
        </div>
        <div className="max-w-md mx-auto">
          <ProgressBar
            value={uploadProgress}
            label={done ? "Finalizando envio..." : "Enviando arquivo..."}
          />
          <div className="text-xs font-mono text-muted/50 mt-4 text-center">
            {selectedFile.name} · {formatSize(selectedFile.size)}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div
        className={cn(
          "relative border rounded-2xl text-center cursor-pointer transition-all overflow-hidden bg-surface",
          selectedFile ? "p-5" : "py-9 px-5",
          isDragging
            ? "border-accent/35 bg-[#131313]"
            : "border-border hover:border-accent/35 hover:bg-[#131313]"
        )}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        role="button"
        tabIndex={0}
        onKeyDown={e => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onClick={() => inputRef.current?.click()}
      >
        {/* Glow effect */}
        <div
          className={cn(
            "absolute inset-0 pointer-events-none transition-opacity duration-300",
            isDragging ? "opacity-100" : "opacity-0 group-hover:opacity-100"
          )}
          style={{
            background:
              "radial-gradient(ellipse at 50% 0%, var(--color-accent-glow) 0%, transparent 70%)",
          }}
        />

        <input
          ref={inputRef}
          type="file"
          className="hidden"
          accept={ACCEPTED_TYPES.join(",")}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) selectFile(file);
          }}
        />

        {selectedFile ? (
          <div className="relative flex items-center gap-4 text-left">
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{selectedFile.name}</div>
              <div className="text-sm mt-1 text-zinc-400 font-mono">
                {formatSize(selectedFile.size)} · {reading ? "Lendo duração…" : duration ? timestamp(Math.round(duration)) : "Duração indisponível"}
              </div>
            </div>
            <span className="text-sm text-accent">Trocar arquivo</span>
          </div>
        ) : <div className="relative z-10">
          {/* Music icon */}
          <div className="w-12 h-12 mx-auto mb-4 bg-surface-hover border border-border rounded-2xl flex items-center justify-center">
            <svg
              width="28"
              height="28"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              className="text-accent"
            >
              <path d="M9 18V5l12-2v13" />
              <circle cx="6" cy="18" r="3" />
              <circle cx="18" cy="16" r="3" />
            </svg>
          </div>

          <div className="text-lg font-medium text-text mb-3">
            Arraste um áudio ou vídeo
          </div>
          <div className="text-sm font-mono text-muted mt-1">
            ou clique para selecionar do computador
          </div>

          {/* Format tags */}
          <div className="flex gap-2.5 justify-center flex-wrap mt-5">
            {FORMAT_TAGS.map((f) => (
              <span
                key={f}
                className="text-[11px] font-mono px-3.5 py-1.5 bg-surface-hover border border-border rounded-md text-muted"
              >
                {f}
              </span>
            ))}
          </div>
        </div>}
      </div>

      <fieldset>
        <legend className="mb-3 font-medium">Modelo de transcrição</legend>
        <div className="grid sm:grid-cols-2 gap-3">
          {(["scribe_v3", "gpt-transcribe"] as const).map(id => {
            const option = models[id];
            return (
              <label key={id} className={cn(
                "rounded-2xl border p-5 cursor-pointer transition-colors focus-within:ring-1 focus-within:ring-accent",
                model === id ? "border-accent/60 bg-accent-glow" : "border-border bg-surface hover:border-zinc-600"
              )}>
                <span className="flex items-center justify-between gap-2">
                  <span className="text-lg font-medium">{option.name}</span>
                  <input type="radio" name="model" value={id} checked={model === id}
                    onChange={() => setModel(id)} className="size-4 accent-accent" />
                </span>
                <span className="block text-sm text-zinc-400 mt-1">{option.provider} · {formatUSD(option.rate)}/h</span>
                <span className="block text-sm mt-3 text-zinc-300">
                  {id === "scribe_v3" ? "Locutores e horários clicáveis" : "Texto contínuo com prévia ao vivo"}
                </span>
                {selectedFile && <span className="flex items-center justify-between gap-2 border-t border-white/10 pt-3 mt-4">
                  <span className="text-sm text-zinc-400">Estimativa</span>
                  <span className="font-mono">{reading ? "…" : formatUSD(estimateUsd(duration, option.rate))}</span>
                </span>}
              </label>
            );
          })}
        </div>
      </fieldset>
      {model === "scribe_v3" && <CreditBalance duration={duration} />}
      {selectedFile && (
        <div className="space-y-3">
          <p className="text-xs text-zinc-400" aria-live="polite">
            {reading ? "Calculando custos…" : !duration
              ? "Sem duração disponível, só é possível comparar as tarifas por hora."
              : model === "gpt-transcribe"
                ? "Estimativa para uma passagem pelo áudio. Trechos reprocessados podem aumentar o custo."
                : "Estimativa pela duração do arquivo. O valor final depende do plano da ElevenLabs."}
          </p>
          <button type="button" disabled={reading} onClick={handleUpload}
            className="w-full rounded-xl p-4 font-semibold text-bg bg-accent hover:brightness-95 cursor-pointer disabled:opacity-50">
            Transcrever com {models[model].name}
          </button>
        </div>
      )}

      {error && (
        <div className="bg-error/8 border border-error/20 rounded-lg px-6 py-5 text-xs font-mono text-error animate-fade-in">
          ⚠ {error}
        </div>
      )}
    </div>
  );
}
