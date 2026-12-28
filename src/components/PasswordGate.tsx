import { useState, type ReactNode } from "react";
import { useConvex, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { PASSWORD_KEY, PasswordContext } from "../lib/password";
import { WaveformIcon } from "./WaveformIcon";

export function PasswordGate({ children }: { children: ReactNode }) {
  const convex = useConvex();
  const [password, setPassword] = useState(() => localStorage.getItem(PASSWORD_KEY) ?? "");
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const valid = useQuery(api.auth.check, password ? { password } : "skip");

  if (password && valid) {
    return <PasswordContext.Provider value={password}>{children}</PasswordContext.Provider>;
  }
  if (password && valid === undefined) {
    return <div className="h-screen flex items-center justify-center"><WaveformIcon animate /></div>;
  }

  async function submit() {
    const candidate = value.trim();
    if (!candidate || busy) return;
    setBusy(true);
    setError("");
    try {
      if (await convex.query(api.auth.check, { password: candidate })) {
        localStorage.setItem(PASSWORD_KEY, candidate);
        setPassword(candidate);
      } else {
        setError("Senha incorreta.");
      }
    } catch {
      setError("Não foi possível verificar a senha. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <form onSubmit={e => { e.preventDefault(); void submit(); }}
        className="w-full max-w-sm space-y-5 p-6 rounded-2xl bg-surface border border-border">
        <h1 className="text-xl font-semibold">Transcriber</h1>
        <div className="space-y-2">
          <label className="block text-sm" htmlFor="password">Senha</label>
          <input id="password" type="password" autoComplete="current-password" autoFocus
            className="w-full rounded-xl px-4 py-3 border border-border-hover bg-bg outline-none focus:border-accent"
            value={value} disabled={busy} onChange={e => setValue(e.target.value)} />
        </div>
        {error && <p role="alert" className="text-red-300 text-sm">{error}</p>}
        <button disabled={busy || !value.trim()}
          className="w-full bg-accent text-bg font-semibold rounded-xl px-4 py-3 cursor-pointer disabled:opacity-50">
          {busy ? "Verificando…" : "Entrar"}
        </button>
      </form>
    </main>
  );
}
