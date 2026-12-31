import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AutomationRulesTab } from "../components/AutomationRulesTab";
import { ToastProvider } from "../components/ToastProvider";

describe("AutomationRulesTab", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("lista regras e histórico, abre modal com presets, simula dry-run e confirma exclusão", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes("/simulate") && init?.method === "POST") {
        return {
          ok: true,
          json: async () => ({
            rule_id: 1,
            rule_name: "Stop-Loss R$ 40",
            evaluated_entities: 5,
            matched_count: 1,
            matches: [
              {
                entity_id: 10,
                entity_name: "CJ10_sem_vendas",
                reason: "Gastou R$ 58,33 (>= R$ 40,00) com 0 vendas no período.",
                would_action: "notify_only",
                in_cooldown: false,
              },
            ],
          }),
        } as Response;
      }
      if (url.includes("/api/automations/rules")) {
        return {
          ok: true,
          json: async () => ({
            items: [
              {
                id: 1,
                name: "Stop-Loss R$ 40",
                is_active: true,
                scope: "adset",
                date_window: "today",
                condition_type: "spend_no_sales",
                threshold_spend_cents: 4000,
                threshold_cpa_cents: 0,
                threshold_roas: 0,
                min_sales_count: 0,
                action_type: "notify_only",
                webhook_url: null,
                cooldown_minutes: 180,
                last_triggered_at: null,
                created_at: "2026-12-31T11:30:00-03:00",
              },
            ],
            total: 1,
            page: 1,
            limit: 50,
            total_pages: 1,
          }),
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({
          items: [],
          total: 0,
          page: 1,
          limit: 30,
          total_pages: 1,
        }),
      } as Response;
    });

    render(
      <ToastProvider>
        <AutomationRulesTab />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Stop-Loss R$ 40")).toBeInTheDocument();
    });

    // Simulação Dry-Run
    fireEvent.click(screen.getByRole("button", { name: /Simular/i }));
    await waitFor(() => {
      expect(screen.getByText("CJ10_sem_vendas")).toBeInTheDocument();
    });

    // Modal de criação com modelos rápidos
    fireEvent.click(screen.getByRole("button", { name: /Nova Regra/i }));
    expect(screen.getByRole("dialog", { name: "Nova Regra Automática" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Escala por ROAS/i }));
    expect(screen.getByDisplayValue("Alerta de Escala: ROAS >= 2.5x")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    // Pop-up de confirmação de exclusão
    fireEvent.click(screen.getByRole("button", { name: /Excluir regra Stop-Loss R\$ 40/i }));
    expect(
      screen.getByText(/Tem certeza que deseja excluir permanentemente a regra/i)
    ).toBeInTheDocument();
  });
});
