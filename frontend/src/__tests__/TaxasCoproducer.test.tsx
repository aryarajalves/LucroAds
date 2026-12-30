import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";

import * as apiModule from "../lib/api";
import { ToastProvider } from "../components/ToastProvider";
import { TaxasPage } from "../pages/TaxasPage";

describe("TaxasPage - Coprodutor também paga o tráfego", () => {
  it("alterna e salva coproducer_shares_traffic=true no PUT /api/finance/settings", async () => {
    const spy = vi.spyOn(apiModule, "apiRequest").mockImplementation(async (path, opts) => {
      if (path === "/api/finance/settings" && (!opts || opts.method === "GET")) {
        return {
          id: 1,
          sales_tax_percent: 0,
          default_gateway_fee_percent: 0,
          default_product_cost_cents: 0,
          coproducer_shares_traffic: false,
          updated_at: null,
        } as never;
      }
      if (path.startsWith("/api/products")) {
        return { items: [], total: 0, page: 1, limit: 50, total_pages: 1 } as never;
      }
      return {} as never;
    });

    render(
      <ToastProvider>
        <TaxasPage />
      </ToastProvider>
    );

    const toggle = await screen.findByRole("switch", {
      name: /Coprodutor também paga o tráfego/i,
    });
    expect(toggle).toHaveAttribute("aria-checked", "false");

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "true");

    // Já salva automaticamente no clique do switch sem precisar clicar em "Salvar configurações"
    await waitFor(() => {
      const putCall = spy.mock.calls.find(
        ([p, o]) => p === "/api/finance/settings" && o?.method === "PUT"
      );
      expect(putCall).toBeDefined();
      const body = JSON.parse(String(putCall?.[1]?.body));
      expect(body.coproducer_shares_traffic).toBe(true);
    });

    spy.mockRestore();
  });
});
