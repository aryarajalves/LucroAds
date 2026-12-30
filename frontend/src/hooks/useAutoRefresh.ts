import { useEffect, useRef } from "react";

export const DEFAULT_AUTO_REFRESH_MS = 60_000;

/**
 * Executa uma função de atualização silenciosa periodicamente enquanto a aba
 * estiver visível e o hook estiver habilitado. Também atualiza quando o usuário
 * retorna à aba após o intervalo mínimo ter decorrido.
 */
export function useAutoRefresh(
  callback: () => void | Promise<void>,
  intervalMs: number = DEFAULT_AUTO_REFRESH_MS,
  enabled: boolean = true
): void {
  const callbackRef = useRef(callback);
  const runningRef = useRef(false);
  const lastRunRef = useRef<number>(Date.now());

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    if (!enabled || intervalMs <= 0) return;

    const runSafely = () => {
      if (runningRef.current) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      runningRef.current = true;
      lastRunRef.current = Date.now();
      Promise.resolve(callbackRef.current()).finally(() => {
        runningRef.current = false;
      });
    };

    const timer = window.setInterval(runSafely, intervalMs);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && Date.now() - lastRunRef.current >= intervalMs) {
        runSafely();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [intervalMs, enabled]);
}
