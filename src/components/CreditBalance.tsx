import { usePassword } from "../lib/password";
import { useEffect, useState } from "react";
import { useAction, useQuery } from "convex/react";
import { RefreshCw } from "lucide-react";
import { api } from "../../convex/_generated/api";
import { creditForecast, creditRate } from "../../convex/costs";

const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const date = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric",
});

export function CreditBalance({ duration }: { duration?: number }) {
  const password = usePassword();
  const runs = useQuery(api.transcriptions.listTranscriptions, { password });
  const fetchBalance = useAction(api.credits.balance);
  const [balance, setBalance] = useState<Awaited<ReturnType<typeof fetchBalance>>>();
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  // Also refresh if a background Scribe job completes while the form is open.
  const completed = runs?.filter(r => r.model === "scribe_v3" && r.status !== "processing")
    .map(r => r._id).join(",");

  useEffect(() => {
    if (completed === undefined) return;
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const result = await fetchBalance({ password });
        if (active) setBalance(result);
      } catch {
        if (active) setBalance({ error: "Saldo indisponível. Tente atualizar." });
      } finally {
        if (active) setLoading(false);
      }
    }, 0);
    return () => { active = false; clearTimeout(timer); };
  }, [fetchBalance, password, refresh, completed]);

  const usage = balance && !("error" in balance) ? balance : null;
  const forecast = usage && creditForecast(usage.limit, usage.used, creditRate(runs ?? []), duration);

  return (
    <section aria-label="Créditos da ElevenLabs" className="rounded-2xl border border-border bg-surface p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-medium">Créditos da ElevenLabs</h3>
        <button type="button" disabled={loading} onClick={() => setRefresh(n => n + 1)}
          className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-accent cursor-pointer disabled:opacity-60">
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          {loading ? "Consultando…" : "Atualizar"}
        </button>
      </div>
      {balance && "error" in balance && <p role="status" className="text-sm text-amber-300">{balance.error}</p>}
      {usage && forecast && <>
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <strong className="text-2xl text-accent tabular-nums">{number.format(forecast.remaining)}</strong>
          <span className="text-sm text-zinc-300">disponíveis de {number.format(usage.limit)}</span>
          {usage.resetsAt && <span className="ml-auto text-xs text-zinc-400">Renovação em {date.format(usage.resetsAt)}</span>}
        </div>
        <div>
          <div className="h-1.5 rounded-full overflow-hidden bg-white/10">
            <div className="h-full bg-accent rounded-full" style={{ width: Math.min(100, forecast.percent ?? 0) + "%" }} />
          </div>
          <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-zinc-400 tabular-nums">
            <span>{number.format(usage.used)} usados{forecast.percent != null && " · " + number.format(forecast.percent) + "%"}</span>
            {forecast.hours != null && <span>≈ {number.format(forecast.hours)} h de Scribe v3 restantes</span>}
          </div>
        </div>
        <div className="text-xs text-zinc-400" aria-live="polite">
          {forecast.after != null && forecast.estimated != null && (
            <p className="text-sm text-zinc-200 mb-2">
              Este arquivo ≈ {number.format(forecast.estimated)} créditos · {" "}
              {forecast.after < 0
                ? <strong className="text-amber-300">Faltariam {number.format(-forecast.after)} créditos</strong>
                : <strong>Saldo previsto de {number.format(forecast.after)}</strong>}
            </p>
          )}
          {forecast.hours != null ? "Estimativas baseadas no consumo por hora das rodadas recentes do Scribe v3."
            : "A previsão ficará disponível após uma rodada do Scribe com consumo registrado."}
        </div>
      </>}
    </section>
  );
}
