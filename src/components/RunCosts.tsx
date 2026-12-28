import { usePassword } from "../lib/password";
import { formatUSD, usd } from "../lib/formatUSD";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import { estimateUsd, models } from "../../convex/costs";
import { timestamp } from "../../convex/turns";

type Run = Pick<Doc<"transcriptions">, "model" | "cost" | "status" | "fromCaptions" | "supadata">;
const credits = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });
const date = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function amount({ cost, status }: Run) {
  if (status === "processing") return "Calculando…";
  return formatUSD(cost?.seconds == null ? undefined :
    estimateUsd(cost.seconds + (cost.retrySeconds ?? 0), cost.usdPerHour));
}

function lookupLabel(usage: NonNullable<Run["supadata"]>) {
  const n = usage.credits;
  if (n == null) return "Supadata · consumo não informado";
  return `Supadata · ${usage.estimated ? "≈ " : ""}${credits.format(n)} ${n === 1 ? "crédito" : "créditos"}`;
}

export function RunCost({ run }: { run: Run }) {
  const { cost, model } = run;
  if (run.fromCaptions) return (
    <section className="flex flex-wrap gap-2 justify-between rounded-xl bg-surface border border-border p-5 text-sm">
      <span>Legendas do YouTube · {timestamp(Math.round(cost?.seconds ?? 0))}</span>
      <span className="text-accent font-mono">{run.supadata ? lookupLabel(run.supadata) : "Sem custo"}</span>
    </section>
  );
  const items = [
    ["Duração", cost?.seconds != null ? timestamp(Math.round(cost.seconds)) : "—"],
    ["Tarifa por hora", cost ? usd.format(cost.usdPerHour) : "—"],
    ...(model === "gpt-transcribe"
      ? [["Tempo reprocessado", cost?.retrySeconds != null ? timestamp(Math.round(cost.retrySeconds)) : "—"]]
      : [["Créditos da API", cost?.credits != null ? credits.format(cost.credits) : "—"]]),
  ];
  return (
    <section className="rounded-2xl border border-border bg-surface p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-medium">Custo da rodada</h3>
        <span className="font-mono text-accent">{cost && "Estimativa · "}{amount(run)}</span>
      </div>
      {run.supadata && <p className="mt-2 text-sm text-zinc-400">{lookupLabel(run.supadata)}</p>}
      {cost && <>
        <dl className="flex flex-wrap gap-x-10 gap-y-3 my-4">
          {items.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-zinc-400">{label}</dt>
              <dd className="mt-1 font-mono tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-zinc-400">
          {model === "gpt-transcribe"
            ? cost.retrySeconds == null
              ? "Estimativa para uma passagem pelo áudio. Novas tentativas podem aumentar o custo."
              : "A estimativa inclui os trechos reprocessados pelo GPT-Transcribe."
            : "Estimativa pela duração e tarifa de tabela. Os créditos informados pela API já correspondem a esta rodada."}
        </p>
      </>}
    </section>
  );
}

export function RecentCosts({ onSelect }: { onSelect: (id: Id<"transcriptions">) => void }) {
  const password = usePassword();
  const recent = useQuery(api.transcriptions.listTranscriptions, { password });
  if (!recent?.length) return null;
  return (
    <section className="rounded-2xl border border-border bg-surface overflow-hidden">
      <div className="flex justify-between items-baseline gap-2 px-6 py-5">
        <h3 className="font-medium">Custos das rodadas recentes</h3>
        <span className="text-xs text-zinc-400">Estimativa em USD</span>
      </div>
      <div className="max-h-72 overflow-auto">
        {recent.map(run => (
          <button key={run._id} onClick={() => onSelect(run._id)}
            className="flex w-full items-center justify-between gap-4 border-t border-border px-6 py-3 text-left cursor-pointer hover:bg-surface-hover">
            <span className="min-w-0">
              <span className="block truncate text-sm">{run.fileName}</span>
              <span className="block text-xs text-zinc-400 mt-1">
                {date.format(run._creationTime)}
                {run.fromCaptions && " · Legendas do YouTube"}{run.model && " · " + models[run.model].name}
                {run.cost?.seconds != null && " · " + timestamp(Math.round(run.cost.seconds))}
                {run.supadata && " · " + lookupLabel(run.supadata)}
              </span>
            </span>
            <span className={`font-mono text-sm shrink-0 ${run.cost ? "text-accent" : "text-zinc-400"}`}>{run.supadata && run.fromCaptions ? "Sem Scribe" : amount(run)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
