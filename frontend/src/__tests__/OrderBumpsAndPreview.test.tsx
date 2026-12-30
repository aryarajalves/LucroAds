import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";

import * as apiModule from "../lib/api";
import { MetaAdPreviewModal } from "../components/MetaAdPreviewModal";
import { ResumoOrderBumpsTab } from "../components/ResumoOrderBumpsTab";
import { DashboardSummary, MetaRow } from "../types/api";

describe("ResumoOrderBumpsTab e MetaAdPreviewModal", () => {
  it("exibe os 3 Order Bumps com preços distintos e taxa de conversão no Resumo", () => {
    const summary: DashboardSummary = {
      period: { preset: "today", start_date: "2026-12-30", end_date: "2026-12-30" },
      kpis: {
        net_revenue_cents: 7840,
        gross_revenue_cents: 13380,
        ad_spend_cents: 2000,
        roas: 3.92,
        profit_cents: 5840,
        pending_sales_cents: 0,
        roi: 292,
        product_costs_cents: 0,
        refunded_sales_cents: 0,
        margin_percent: 74.5,
        additional_expenses_cents: 0,
        sales_tax_cents: 0,
        refund_rate_percent: 0,
        platform_fees_cents: 0,
        approved_orders_count: 4,
        main_sales_count: 1,
        main_revenue_cents: 2590,
        order_bump_count: 3,
        order_bump_revenue_cents: 5250,
        order_bump_rate_percent: 300,
        pending_orders_count: 0,
        refunded_orders_count: 0,
      },
      sales_by_product: [
        { product_id: 1, product_name: "Bússola Astrológica", orders_count: 1, net_revenue_cents: 2590 },
      ],
      order_bumps_by_product: [
        { product_id: 2, product_name: "OB 1 - Guia", orders_count: 1, net_revenue_cents: 1200, gross_revenue_cents: 1990 },
        { product_id: 3, product_name: "OB 2 - Mapa", orders_count: 1, net_revenue_cents: 1850, gross_revenue_cents: 2990 },
        { product_id: 4, product_name: "OB 3 - Áudio", orders_count: 1, net_revenue_cents: 2200, gross_revenue_cents: 3700 },
      ],
    };

    render(<ResumoOrderBumpsTab summary={summary} />);

    expect(screen.getByText("Order Bumps Vendidos")).toBeInTheDocument();
    expect(screen.getByText("300,0%")).toBeInTheDocument();
    expect(screen.getByText("OB 1 - Guia")).toBeInTheDocument();
    expect(screen.getByText("OB 2 - Mapa")).toBeInTheDocument();
    expect(screen.getByText("OB 3 - Áudio")).toBeInTheDocument();
    expect(screen.getByText("R$ 52,50")).toBeInTheDocument();
  });

  it("carrega preview de vídeo da Meta sob demanda no modal e fecha via botão Fechar", async () => {
    const spy = vi.spyOn(apiModule, "apiRequest").mockResolvedValueOnce({
      ad_id: 10,
      external_id: "1202999",
      name: "AD05_VIDEO",
      status: "ACTIVE",
      media_type: "video",
      video_id: "998877",
      video_url: "https://video.fbcdn.net/v/ad05.mp4",
      video_length_sec: 35,
      image_url: "https://scontent.fbcdn.net/thumb.jpg",
      preview_iframe_src: null,
      primary_text: "Copy do criativo vencedor",
      headline: "Descubra agora",
      cta: "LEARN_MORE",
    });

    const onClose = vi.fn();
    const ad: MetaRow = {
      id: 10,
      external_id: "1202999",
      name: "AD05_VIDEO",
      status: "ACTIVE",
      budget_cents: 0,
      last_sync_at: null,
      sales_count: 1,
      order_bump_count: 2,
      cpa_cents: 1500,
      spend_cents: 1500,
      revenue_cents: 5600,
      profit_cents: 4100,
      roas: 3.73,
      impressions: 1200,
      clicks: 30,
      ctr_percent: 2.5,
      cpc_cents: 50,
    };

    render(<MetaAdPreviewModal ad={ad} onClose={onClose} />);

    await waitFor(() => {
      expect(screen.getByText("Copy do criativo vencedor")).toBeInTheDocument();
    });
    expect(screen.getByText("Descubra agora")).toBeInTheDocument();
    const videoEl = document.querySelector("video");
    expect(videoEl).not.toBeNull();
    expect(videoEl?.getAttribute("src")).toBe("https://video.fbcdn.net/v/ad05.mp4");

    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});
