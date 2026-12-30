import React from "react";
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useAutoRefresh } from "../hooks/useAutoRefresh";

function TestHarness({
  onTick,
  intervalMs = 60_000,
  enabled = true,
}: {
  onTick: () => void | Promise<void>;
  intervalMs?: number;
  enabled?: boolean;
}) {
  useAutoRefresh(onTick, intervalMs, enabled);
  return <div>ok</div>;
}

describe("useAutoRefresh", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("dispara o callback no intervalo configurado enquanto a aba está visível", async () => {
    const onTick = vi.fn();
    render(<TestHarness onTick={onTick} intervalMs={10_000} />);

    expect(onTick).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(onTick).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });
    expect(onTick).toHaveBeenCalledTimes(3);
  });

  it("não dispara quando enabled=false", async () => {
    const onTick = vi.fn();
    render(<TestHarness onTick={onTick} intervalMs={10_000} enabled={false} />);

    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    expect(onTick).not.toHaveBeenCalled();
  });

  it("pausa com a aba oculta e atualiza ao voltar para visível após o intervalo", async () => {
    const onTick = vi.fn();
    render(<TestHarness onTick={onTick} intervalMs={10_000} />);

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });

    await act(async () => {
      vi.advanceTimersByTime(25_000);
    });
    expect(onTick).not.toHaveBeenCalled();

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(onTick).toHaveBeenCalledTimes(1);
  });

  it("evita concorrência quando a requisição anterior ainda está em andamento", async () => {
    let resolvePending: (() => void) | null = null;
    const onTick = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolvePending = resolve;
        })
    );

    render(<TestHarness onTick={onTick} intervalMs={10_000} />);

    await act(async () => {
      vi.advanceTimersByTime(10_000);
    });
    expect(onTick).toHaveBeenCalledTimes(1);

    // Próximo tick com a promise ainda pendente não deve sobrepor
    await act(async () => {
      vi.advanceTimersByTime(10_000);
    });
    expect(onTick).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolvePending?.();
    });

    await act(async () => {
      vi.advanceTimersByTime(10_000);
    });
    expect(onTick).toHaveBeenCalledTimes(2);
  });

  it("limpa intervalo e listener ao desmontar o componente", async () => {
    const onTick = vi.fn();
    const { unmount } = render(<TestHarness onTick={onTick} intervalMs={10_000} />);

    unmount();

    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    expect(onTick).not.toHaveBeenCalled();
  });
});
