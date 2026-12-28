import { usePassword } from "../lib/password";
import { useState, useRef } from "react";
import { useMutation } from "convex/react";
import { Link2 } from "lucide-react";
import { api } from "../../convex/_generated/api";
import { youtubeId, watchUrl } from "../../convex/youtube";
import { SCRIBE_USD_PER_HOUR } from "../../convex/costs";
import { formatUSD } from "../lib/formatUSD";
import { CreditBalance } from "./CreditBalance";

export function YoutubeInput({ onComplete }: {onComplete: (id: string) => void}) {
  const password = usePassword();
  const create = useMutation(api.transcriptions.createYoutube);
  const [value, setValue] = useState("");
  const [allowScribe, setAllowScribe] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  async function submit(link: string) {
    const id = youtubeId(link);
    if (!id) return setError("Cole o link de um vídeo do YouTube, não de um canal ou playlist.");
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const captions = await fetch("/api/captions?id=" + id, {signal: AbortSignal.timeout(20000)})
        .then(r => r.status === 200 ? r.json() : undefined).catch(() => undefined);
      const row = await create({password, url: watchUrl(id), allowScribe, captions});
      onComplete(row);
    } catch {
      setError("Não foi possível iniciar a transcrição. Tente novamente.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <div className="space-y-6">
    <form onSubmit={e => { e.preventDefault(); void submit(value); }}
      className="space-y-5 p-6 rounded-2xl bg-surface border border-border">
      <label className="block" htmlFor="youtube-link">Link do vídeo</label>
      <div className="flex gap-2 items-center">
        <div className="flex items-center gap-3 flex-1 min-w-0 rounded-xl px-4 py-3 border border-border-hover bg-bg focus-within:border-accent">
          <Link2 className="text-accent shrink-0" size={18}/>
          <input id="youtube-link" type="text" inputMode="url" autoComplete="off"
            className="min-w-0 w-full outline-none" placeholder="https://www.youtube.com/watch?v=…"
            value={value} disabled={busy} onChange={e => setValue(e.target.value)}
            onPaste={e => {
              const link = e.clipboardData.getData("text").trim();
              if (!youtubeId(link)) return;
              e.preventDefault();
              setValue(link);
              void submit(link);
            }}/>
        </div>
        <button className="bg-accent text-bg font-semibold rounded-xl px-4 py-3 cursor-pointer disabled:opacity-50"
          disabled={busy || !value.trim()}>Transcrever</button>
      </div>
      <p role="status" className="text-sm text-zinc-300">{busy ? "Buscando legendas públicas…" :
        "Ao colar o link, a busca começa automaticamente. Se a busca direta falhar, a Supadata consulta as legendas existentes. A consulta pode consumir 1 crédito da Supadata, mesmo sem resultado."}</p>
      <label className="flex gap-3 items-start text-sm cursor-pointer border-t border-border pt-4">
        <input type="checkbox" checked={allowScribe} disabled={busy} className="accent-accent size-4 mt-0.5"
          onChange={e => setAllowScribe(e.target.checked)}/>
        <span>Usar Scribe v3 se as legendas estiverem inacessíveis
          <span className="block mt-1 text-zinc-400">Consome créditos automaticamente · {formatUSD(SCRIBE_USD_PER_HOUR)}/h · Inclui identificação de locutores.</span>
        </span>
      </label>
      {error && <p role="alert" className="text-red-300 text-sm">{error}</p>}
    </form>
    {allowScribe && <CreditBalance />}
  </div>;
}
