import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { OrganicSalesPanel } from "../components/OrganicSalesPanel";
import { ToastProvider } from "../components/ToastProvider";

describe("OrganicSalesPanel", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renderiza vendas orgânicas, quebra por origem e badge de Order Bump", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({
        period: { preset: "today", start_date: "2026-12-30", end_date: "2026-12-30" },
        summary: {
          total_orders: 2,
          main_sales_count: 1,
          order_bump_count: 1,
          net_revenue_cents: 5500,
          gross_revenue_cents: 6690,
        },
        by_source: [
          {
            source_label: "bio-instagram",
            main_sales_count: 1,
            order_bump_count: 1,
            net_revenue_cents: 5500,
          },
        ],
        items: [
          {
            id: 1,
            external_transaction_id: "HP_ORG_1C1",
            product_name: "Bússola Astrológica",
            buyer_name: "Maria Bio",
            is_order_bump: false,
            source_label: "bio-instagram",
            gross_amount_cents: 4700,
            net_amount_cents: 4000,
            ordered_at: "2026-12-30T14:00:00-03:00",
          },
          {
            id: 2,
            external_transaction_id: "HP_ORG_1C2",
            product_name: "Guia Astral OB",
            buyer_name: "Maria Bio",
            is_order_bump: true,
            source_label: "bio-instagram",
            gross_amount_cents: 1990,
            net_amount_cents: 1500,
            ordered_at: "2026-12-30T14:00:05-03:00",
          },
        ],
        total: 2,
        page: 1,
        limit: 20,
        total_pages: 1,
      }),
    } as Response);

    render(
      <ToastProvider>
        <OrganicSalesPanel preset="today" shareOfTotalPercent={50} />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Bússola Astrológica")).toBeInTheDocument();
    });
    expect(screen.getByText("Guia Astral OB")).toBeInTheDocument();
    expect(screen.getByText("OB")).toBeInTheDocument();
    expect(screen.getByText("50.0%")).toBeInTheDocument();
    expect(screen.getAllByText("bio-instagram").length).toBeGreaterThanOrEqual(2);
  });

  it("exibe estado vazio quando não há vendas orgânicas no período", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({
        period: { preset: "today", start_date: "2026-12-30", end_date: "2026-12-30" },
        summary: {
          total_orders: 0,
          main_sales_count: 0,
          order_bump_count: 0,
          net_revenue_cents: 0,
          gross_revenue_cents: 0,
        },
        by_source: [],
        items: [],
        total: 0,
        page: 1,
        limit: 20,
        total_pages: 1,
      }),
    } as Response);

    render(
      <ToastProvider>
        <OrganicSalesPanel preset="today" />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(
        screen.getByText(/Nenhuma venda orgânica \(sem anúncio vinculado\) neste período/i)
      ).toBeInTheDocument();
    });
  });
});
