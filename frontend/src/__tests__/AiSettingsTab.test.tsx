import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AiSettingsTab } from "../components/AiSettingsTab";
import { ToastProvider } from "../components/ToastProvider";

const mockApiRequest = vi.fn();

vi.mock("../lib/api", async () => {
  const actual = await vi.importActual<typeof import("../lib/api")>("../lib/api");
  return {
    ...actual,
    apiRequest: (...args: unknown[]) => mockApiRequest(...args),
  };
});

describe("AiSettingsTab — Seleção de Modelos OpenAI Famílias 5/6 e Custos Input/Output", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApiRequest.mockImplementation((path: string, opts?: RequestInit) => {
      if (path === "/api/spy/settings" && (!opts || opts.method === "GET")) {
        return Promise.resolve({
          settings: {
            ai_provider: "openai",
            ai_model: "gpt-5-mini",
            has_ai_api_key: true,
            masked_ai_api_key: "sk-p****9999",
            ai_models_catalog: [
              {
                id: "gpt-5-mini",
                provider: "openai",
                family: "OpenAI Família 5",
                label: "GPT-5 Mini (Custo-Benefício Recomendado)",
                input_usd_per_1m: 0.25,
                output_usd_per_1m: 2.0,
              },
              {
                id: "gpt-6.2-sol",
                provider: "openai",
                family: "OpenAI Família 6",
                label: "GPT-6.2 Sol (Intermediário Avançado)",
                input_usd_per_1m: 2.0,
                output_usd_per_1m: 10.0,
              },
            ],
          },
        });
      }
      if (path === "/api/spy/settings" && opts?.method === "PUT") {
        const body = JSON.parse(String(opts.body || "{}"));
        return Promise.resolve({
          settings: {
            ai_provider: "openai",
            ai_model: body.ai_model,
            has_ai_api_key: true,
            masked_ai_api_key: "sk-p****9999",
            ai_models_catalog: [],
          },
        });
      }
      return Promise.resolve({});
    });
  });

  it("exibe dropdown com modelos OpenAI famílias 5 e 6, mostra custos de input/output e salva o modelo escolhido", async () => {
    render(
      <ToastProvider>
        <AiSettingsTab />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getAllByText("GPT-5 Mini (Custo-Benefício Recomendado)").length).toBeGreaterThanOrEqual(1);
    });

    // Verifica exibição dos custos de input/output e ausência de campo input de API Key na UI
    expect(screen.getAllByText("US$ 0,25").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("US$ 2,00").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("GPT-6.2 Sol (Intermediário Avançado)")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("sk-...")).not.toBeInTheDocument();

    // Seleciona GPT-6.2 Sol e salva
    fireEvent.click(screen.getByText("GPT-6.2 Sol (Intermediário Avançado)"));
    fireEvent.click(screen.getByRole("button", { name: /Salvar Configurações de IA/i }));

    await waitFor(() => {
      expect(mockApiRequest).toHaveBeenCalledWith(
        "/api/spy/settings",
        expect.objectContaining({
          method: "PUT",
          body: expect.stringContaining('"ai_model":"gpt-6.2-sol"'),
        })
      );
    });
  });
});
