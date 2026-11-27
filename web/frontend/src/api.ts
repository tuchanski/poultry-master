import { useEffect, useState, useCallback } from "react";

export async function api<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api${url}`, {
    ...options,
    credentials: "same-origin",
    cache: "no-store",
    headers:
      options?.body instanceof FormData
        ? options.headers
        : { "Content-Type": "application/json", ...options?.headers },
  });
  if (!response.ok) {
    if (
      response.status === 401 &&
      !["/auth/login", "/auth/setup", "/auth/recover"].includes(url)
    )
      window.dispatchEvent(new Event("poultry:unauthorized"));
    const result = await response.json().catch(() => ({
      error: `Erro ${response.status} ao acessar o servidor.`,
    }));
    throw new Error(result.error || "Não foi possível concluir a operação.");
  }
  return response.json();
}
export function useApi<T>(url: string | null, initial: T) {
  const [data, setData] = useState<T>(initial);
  const [loading, setLoading] = useState(!!url);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((n) => n + 1), []);
  useEffect(() => {
    if (!url) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError("");
    api<T>(url, { signal: controller.signal })
      .then(setData)
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [url, version]);
  return { data, setData, loading, error, refresh };
}
export const number = (n: number) => new Intl.NumberFormat("pt-BR").format(n);
export const percent = (n: number | null) =>
  n === null
    ? "—"
    : `${(n * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
export const date = (value: string, full = false) =>
  new Date(value).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "short",
    ...(full ? { year: "numeric" as const } : {}),
    hour: "2-digit",
    minute: "2-digit",
  });
export const time = (value: string) =>
  new Date(value).toLocaleTimeString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
export const statusLabel = {
  pending: "Aguardando verificação",
  confirmed: "Mortalidade confirmada",
  false_positive: "Falso positivo",
};

export function analysisLabel(name: string) {
  const imported = name.match(/^(granja\d*)-(?:roi-|\d{3}$)/i);
  return imported ? `Monitoramento · ${imported[1]}` : name;
}
