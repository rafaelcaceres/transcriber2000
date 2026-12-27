import YouTubePlayer from "youtube-player";
import { watchUrl } from "../../convex/youtube";
import { useRef, useState, useEffect, useCallback } from "react";
import { Play, Volume2 } from "lucide-react";
import { speakerName, timestamp, type Turn } from "../../convex/turns";

const colors = ["#d4f542", "#88caff", "#ffb990", "#cab2ff", "#6ce3ce", "#ffa6cb", "#f9d477", "#97dda4"];

export function SpeakerTranscript({ turns, url, videoId, captions }: { turns: Turn[]; url: string | null; videoId?: string; captions?: boolean }) {
  const container = useRef<HTMLDivElement>(null);
  const video = useRef<ReturnType<typeof YouTubePlayer> | null>(null);
  const player = useRef<HTMLAudioElement>(null);
  const [active, setActive] = useState(-1);
  const [filter, setFilter] = useState("");
  const [error, setError] = useState(false);
  const speakers = [...new Set(turns.map(t => t.speaker))];

  const sync = useCallback((time: number) => {
    // Several speakers may overlap. Highlight the most recent start.
    let index = turns.length - 1;
    while (index >= 0 && turns[index].start > time) index--;
    setActive(index >= 0 && turns[index].end >= time ? index : -1);
  }, [turns]);

  useEffect(() => {
    if (!videoId || !container.current) return;
    const host = container.current;
    const target = document.createElement("div");
    host.replaceChildren(target);
    const yt = YouTubePlayer(target, {
      videoId, width: "100%", height: "100%",
      playerVars: { origin: window.location.origin, playsinline: 1 },
    });
    video.current = yt;
    let disposed = false;
    let timer: number | undefined;
    const timeout = window.setTimeout(() => setError(true), 15000);
    yt.on("error", () => { if (!disposed) setError(true); });
    yt.on("ready", () => {
      if (disposed) return;
      clearTimeout(timeout);
      setError(false);
      timer = window.setInterval(() => {
        void yt.getCurrentTime().then(time => { if (!disposed) sync(time); });
      }, 500);
    });
    return () => {
      disposed = true;
      clearTimeout(timeout);
      clearInterval(timer);
      video.current = null;
      void yt.destroy().catch(() => {});
      host.replaceChildren();
    };
  }, [videoId, sync]);

  async function seek(start: number) {
    if (videoId) {
      if (error || !video.current) {
        window.open(watchUrl(videoId) + "&t=" + Math.floor(start), "_blank", "noopener,noreferrer");
        return;
      }
      try {
        await video.current.seekTo(start, true);
        await video.current.playVideo();
        sync(start);
      } catch { setError(true); }
      return;
    }
    const audio = player.current;
    if (!audio) return;
    try {
      audio.currentTime = start;
      sync(start);
      await audio.play();
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) setError(true);
    }
  }

  return (
    <>
      <div className="sticky -top-6 z-10 bg-surface border-b border-border px-5 sm:px-8 py-4 space-y-3">
        {videoId && <div ref={container} className="mx-auto aspect-video max-h-[35vh] min-h-[200px] rounded-lg overflow-hidden bg-black" />}
        {videoId && <a className="text-sm text-accent hover:underline" href={watchUrl(videoId)} target="_blank" rel="noreferrer">
          {error ? "Player indisponível. Abrir no YouTube ↗" : "Abrir no YouTube ↗"}
        </a>}
        {url && (
          <audio ref={player} controls preload="metadata" src={url}
            className="w-full h-10 [color-scheme:dark]"
            onTimeUpdate={e => sync(e.currentTarget.currentTime)}
            onSeeked={e => sync(e.currentTarget.currentTime)}
            onPlaying={() => setError(false)}
            onError={() => setError(true)}
          />
        )}
        {!videoId && (!url || error) && <p role="status" className="text-sm text-amber-300">Não foi possível reproduzir a gravação neste navegador.</p>}
        <div className="flex flex-wrap gap-3 items-center justify-between text-sm">
          {!captions && <select aria-label="Filtrar por locutor" value={filter} onChange={e => setFilter(e.target.value)}
            className="rounded-lg border border-border-hover px-3 py-2 bg-surface-hover text-text cursor-pointer">
            <option value="">Todos os locutores ({speakers.length})</option>
            {speakers.map(id => <option key={id} value={id}>{speakerName(id)}</option>)}
          </select>}
          <span className="text-zinc-400 text-xs">Clique no horário para ouvir a fala</span>
        </div>
      </div>
      <ol className="divide-y divide-border">
        {turns.map((turn, index) => {
          if (filter && String(turn.speaker) !== filter) return null;
          const current = index === active;
          const label = timestamp(turn.start);
          const name = captions ? "trecho" : speakerName(turn.speaker);
          const Icon = current ? Volume2 : Play;
          return (
            <li key={index} aria-current={current ? "true" : undefined}
              className={`px-5 sm:px-8 py-5 ${current ? "bg-accent-glow" : ""}`}>
              <div className="flex items-center gap-4 mb-2">
                <button type="button" disabled={!url && !videoId} onClick={() => seek(turn.start)}
                  aria-label={`Ouvir ${name} em ${label}`}
                  className="flex items-center gap-2 text-xs font-mono py-1.5 px-2.5 rounded-md cursor-pointer text-zinc-300 bg-white/5 hover:text-accent focus-visible:outline-accent disabled:opacity-50">
                  <Icon size={13} />{label}
                </button>
                {!captions && <span className="font-medium text-sm" style={{ color: colors[(turn.speaker - 1) % colors.length] }}>{name}</span>}
              </div>
              <p className="leading-7 text-text-secondary">{turn.text}</p>
            </li>
          );
        })}
      </ol>
    </>
  );
}
