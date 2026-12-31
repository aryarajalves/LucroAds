import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";

import {
  DEFAULT_META_COLUMN_ORDER,
  DEFAULT_META_COLUMNS,
  MetaColumnsMenu,
  normalizeColumnOrder,
  reorderMetaColumns,
} from "../components/MetaColumnsMenu";
import { MetaDataTable } from "../components/MetaDataTable";
import { MetaFiltersBar } from "../components/MetaFiltersBar";
import { MetaLevelResponse } from "../types/api";

describe("MetaColumnsMenu e MetaDataTable - Métricas de Funil", () => {
  it("exibe e permite ativar CPC, CTR, Views na Página, Custo/View, IC e Custo/IC no menu Colunas", () => {
    const onToggle = vi.fn();
    render(
      <MetaColumnsMenu
        visibleColumns={DEFAULT_META_COLUMNS}
        columnOrder={DEFAULT_META_COLUMN_ORDER}
        onToggleColumn={onToggle}
        onReorderColumns={vi.fn()}
        onResetDefaults={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Colunas/i }));

    expect(screen.getByText("CPC")).toBeInTheDocument();
    expect(screen.getByText("CTR")).toBeInTheDocument();
    expect(screen.getByText("CPM")).toBeInTheDocument();
    expect(screen.getByText("Views na Página")).toBeInTheDocument();
    expect(screen.getByText("Custo / View")).toBeInTheDocument();
    expect(screen.getByText("Init. Checkout (IC)")).toBeInTheDocument();
    expect(screen.getByText("Custo / IC")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Init. Checkout (IC)"));
    expect(onToggle).toHaveBeenCalledWith("initiate_checkout");
  });

  it("renderiza valores formatados e N/A nas novas colunas da tabela Meta", () => {
    const data: MetaLevelResponse = {
      items: [
        {
          id: 1,
          external_id: "c1",
          name: "Campanha Quiz",
          status: "ACTIVE",
          category: "sales",
          is_hidden: false,
          budget_cents: 5000,
          last_sync_at: null,
          sales_count: 2,
          pending_sales_count: 3,
          pending_revenue_cents: 14100,
          cpa_cents: 5000,
          spend_cents: 10000,
          revenue_cents: 30000,
          profit_cents: 20000,
          roas: 3.0,
          impressions: 2000,
          reach: 1000,
          frequency: 2.0,
          clicks: 50,
          link_clicks: 50,
          cpc_cents: 200,
          ctr_percent: 2.5,
          cpm_cents: 5000,
          landing_page_views: 40,
          cost_per_view_cents: 250,
          initiate_checkout: 10,
          cost_per_ic_cents: 1000,
          video_3s_views: 640,
          video_thruplay: 192,
          hook_rate_percent: 32.0,
          hold_rate_percent: 30.0,
        },
      ],
      total: 1,
      page: 1,
      limit: 20,
      total_pages: 1,
      summary: {
        budget_cents: 5000,
        sales_count: 2,
        pending_sales_count: 3,
        pending_revenue_cents: 14100,
        cpa_cents: 5000,
        spend_cents: 10000,
        revenue_cents: 30000,
        profit_cents: 20000,
        roas: 3.0,
        impressions: 2000,
        reach: 1000,
        frequency: 2.0,
        clicks: 50,
        cpc_cents: 200,
        ctr_percent: 2.5,
        cpm_cents: 5000,
        landing_page_views: 40,
        cost_per_view_cents: 250,
        initiate_checkout: 10,
        cost_per_ic_cents: 1000,
        video_3s_views: 640,
        video_thruplay: 192,
        hook_rate_percent: 32.0,
        hold_rate_percent: 30.0,
      },
    };

    const allOn = {
      ...DEFAULT_META_COLUMNS,
      cpc: true,
      ctr: true,
      cpm: true,
      frequency: true,
      pending_sales: true,
      hook_rate: true,
      hold_rate: true,
      landing_page_views: true,
      cost_per_view: true,
      initiate_checkout: true,
      cost_per_ic: true,
    };

    render(
      <MetaDataTable
        level="campaigns"
        tabLabel="Campanhas"
        tabPlural="CAMPANHAS"
        tableData={data}
        loading={false}
        page={1}
        sortBy="spend"
        sortDir="desc"
        togglingId={null}
        visibleColumns={allOn}
        onSort={vi.fn()}
        onDrillDown={vi.fn()}
        onToggleStatus={vi.fn()}
        onEditBudget={vi.fn()}
        onPageChange={vi.fn()}
      />
    );

    expect(screen.getAllByText("R$ 2,00").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("2,50%").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("2,00").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("32,00%").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("30,00%").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Pendentes (PIX)")).toBeInTheDocument();
    expect(screen.getAllByTitle(/Potencial pendente: R\$ 141,00/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("R$ 50,00").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("40").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("R$ 2,50").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("10").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("R$ 10,00").length).toBeGreaterThanOrEqual(1);
  });

  it("reordena colunas via drag & drop no cabeçalho e normaliza ordem salva", () => {
    const moved = reorderMetaColumns(DEFAULT_META_COLUMN_ORDER, "cpc", "budget");
    expect(moved[0]).toBe("cpc");
    expect(moved[1]).toBe("budget");

    // Normalização remove inválidos/duplicados e completa colunas faltantes
    const normalized = normalizeColumnOrder(["cpc", "invalida", "cpc", "roas"]);
    expect(normalized[0]).toBe("cpc");
    expect(normalized[1]).toBe("roas");
    expect(normalized.length).toBe(DEFAULT_META_COLUMN_ORDER.length);

    const onReorder = vi.fn();
    const cols = { ...DEFAULT_META_COLUMNS, cpc: true, ctr: true };
    render(
      <MetaDataTable
        level="campaigns"
        tabLabel="Campanhas"
        tabPlural="CAMPANHAS"
        tableData={null}
        loading={false}
        page={1}
        sortBy="spend"
        sortDir="desc"
        togglingId={null}
        visibleColumns={cols}
        columnOrder={["cpc", "ctr", ...DEFAULT_META_COLUMN_ORDER]}
        onReorderColumns={onReorder}
        onSort={vi.fn()}
        onDrillDown={vi.fn()}
        onToggleStatus={vi.fn()}
        onEditBudget={vi.fn()}
        onPageChange={vi.fn()}
      />
    );

    const headers = screen.getAllByRole("columnheader");
    // 0 = Status, 1 = Campanhas, 2 = CPC, 3 = CTR
    expect(headers[2]).toHaveTextContent("CPC");
    expect(headers[3]).toHaveTextContent("CTR");

    const dataTransfer = {
      effectAllowed: "",
      dropEffect: "",
      store: {} as Record<string, string>,
      setData(k: string, v: string) {
        this.store[k] = v;
      },
      getData(k: string) {
        return this.store[k] || "";
      },
    };

    fireEvent.dragStart(headers[3], { dataTransfer });
    fireEvent.dragOver(headers[2], { dataTransfer });
    fireEvent.drop(headers[2], { dataTransfer });

    expect(onReorder).toHaveBeenCalledWith("ctr", "cpc");
  });

  it("aciona o filtro Só com vendas na MetaFiltersBar", () => {
    const onToggleOnlyWithSales = vi.fn();
    render(
      <MetaFiltersBar
        showCategoryControls
        lastSyncAt={null}
        syncDays="7"
        syncing={false}
        search=""
        statusFilter="ALL"
        categoryFilter="ALL"
        includeHidden={false}
        onlyWithSales={false}
        preset="last_30d"
        adAccountId=""
        productId=""
        accountOptions={[{ value: "", label: "Qualquer" }]}
        productOptions={[{ value: "", label: "Qualquer" }]}
        onSyncDaysChange={vi.fn()}
        onSync={vi.fn()}
        onSearchChange={vi.fn()}
        onStatusChange={vi.fn()}
        onCategoryChange={vi.fn()}
        onToggleIncludeHidden={vi.fn()}
        onToggleOnlyWithSales={onToggleOnlyWithSales}
        onPresetChange={vi.fn()}
        onAdAccountChange={vi.fn()}
        onProductChange={vi.fn()}
        visibleColumns={DEFAULT_META_COLUMNS}
        columnOrder={DEFAULT_META_COLUMN_ORDER}
        onToggleColumn={vi.fn()}
        onReorderColumns={vi.fn()}
        onResetColumns={vi.fn()}
      />
    );

    const btn = screen.getByRole("button", { name: /Só com vendas/i });
    expect(btn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(btn);
    expect(onToggleOnlyWithSales).toHaveBeenCalledTimes(1);
  });

  it("inicia recolhido com botão Mais informações, exibe contador de filtros ativos e expande/recolhe ao clicar", () => {
    localStorage.removeItem("lucroads_meta_more_info_open_v1");
    render(
      <MetaFiltersBar
        showCategoryControls
        lastSyncAt="2026-12-30T15:56:00-03:00"
        syncDays="7"
        syncing={false}
        search=""
        statusFilter="ACTIVE"
        categoryFilter="sales"
        includeHidden={false}
        onlyWithSales={false}
        preset="last_30d"
        adAccountId=""
        productId=""
        accountOptions={[{ value: "", label: "Qualquer" }]}
        productOptions={[{ value: "", label: "Qualquer" }]}
        onSyncDaysChange={vi.fn()}
        onSync={vi.fn()}
        onSearchChange={vi.fn()}
        onStatusChange={vi.fn()}
        onCategoryChange={vi.fn()}
        onToggleIncludeHidden={vi.fn()}
        onToggleOnlyWithSales={vi.fn()}
        onPresetChange={vi.fn()}
        onAdAccountChange={vi.fn()}
        onProductChange={vi.fn()}
        visibleColumns={DEFAULT_META_COLUMNS}
        columnOrder={DEFAULT_META_COLUMN_ORDER}
        onToggleColumn={vi.fn()}
        onReorderColumns={vi.fn()}
        onResetColumns={vi.fn()}
      />
    );

    // Começa recolhido (clean): filtros avançados não aparecem no DOM
    expect(screen.queryByPlaceholderText("Filtrar por nome")).not.toBeInTheDocument();
    expect(screen.queryByText(/Mostrar ocultas/i)).not.toBeInTheDocument();

    // Botão Mais informações mostra badge com 2 filtros ativos (statusFilter=ACTIVE + categoryFilter=sales)
    const moreBtn = screen.getByRole("button", { name: /Mais informações/i });
    expect(moreBtn).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByLabelText("2 filtros ativos")).toHaveTextContent("2");

    // Ao clicar, abre a gaveta com os filtros avançados
    fireEvent.click(moreBtn);
    expect(moreBtn).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByPlaceholderText("Filtrar por nome")).toBeInTheDocument();
    expect(screen.getByText(/Mostrar ocultas/i)).toBeInTheDocument();
    expect(screen.getByText(/Última sincronização:/i)).toBeInTheDocument();
    expect(localStorage.getItem("lucroads_meta_more_info_open_v1")).toBe("true");

    // Ao clicar novamente, recolhe os filtros
    fireEvent.click(moreBtn);
    expect(moreBtn).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByPlaceholderText("Filtrar por nome")).not.toBeInTheDocument();
    expect(localStorage.getItem("lucroads_meta_more_info_open_v1")).toBe("false");
  });

  it("exibe campos De/Até somente quando o período Personalizado está ativo", () => {
    const onStartDateChange = vi.fn();
    const onEndDateChange = vi.fn();
    const { rerender } = render(
      <MetaFiltersBar
        showCategoryControls
        lastSyncAt={null}
        syncDays="7"
        syncing={false}
        search=""
        statusFilter="ALL"
        categoryFilter="ALL"
        includeHidden={false}
        onlyWithSales={false}
        preset="last_30d"
        startDate="2026-12-10"
        endDate="2026-12-20"
        adAccountId=""
        productId=""
        accountOptions={[{ value: "", label: "Qualquer" }]}
        productOptions={[{ value: "", label: "Qualquer" }]}
        onSyncDaysChange={vi.fn()}
        onSync={vi.fn()}
        onSearchChange={vi.fn()}
        onStatusChange={vi.fn()}
        onCategoryChange={vi.fn()}
        onToggleIncludeHidden={vi.fn()}
        onToggleOnlyWithSales={vi.fn()}
        onPresetChange={vi.fn()}
        onStartDateChange={onStartDateChange}
        onEndDateChange={onEndDateChange}
        onAdAccountChange={vi.fn()}
        onProductChange={vi.fn()}
        visibleColumns={DEFAULT_META_COLUMNS}
        columnOrder={DEFAULT_META_COLUMN_ORDER}
        onToggleColumn={vi.fn()}
        onReorderColumns={vi.fn()}
        onResetColumns={vi.fn()}
      />
    );

    expect(screen.queryByLabelText("Data inicial")).not.toBeInTheDocument();

    rerender(
      <MetaFiltersBar
        showCategoryControls
        lastSyncAt={null}
        syncDays="7"
        syncing={false}
        search=""
        statusFilter="ALL"
        categoryFilter="ALL"
        includeHidden={false}
        onlyWithSales={false}
        preset="custom"
        startDate="2026-12-10"
        endDate="2026-12-20"
        adAccountId=""
        productId=""
        accountOptions={[{ value: "", label: "Qualquer" }]}
        productOptions={[{ value: "", label: "Qualquer" }]}
        onSyncDaysChange={vi.fn()}
        onSync={vi.fn()}
        onSearchChange={vi.fn()}
        onStatusChange={vi.fn()}
        onCategoryChange={vi.fn()}
        onToggleIncludeHidden={vi.fn()}
        onToggleOnlyWithSales={vi.fn()}
        onPresetChange={vi.fn()}
        onStartDateChange={onStartDateChange}
        onEndDateChange={onEndDateChange}
        onAdAccountChange={vi.fn()}
        onProductChange={vi.fn()}
        visibleColumns={DEFAULT_META_COLUMNS}
        columnOrder={DEFAULT_META_COLUMN_ORDER}
        onToggleColumn={vi.fn()}
        onReorderColumns={vi.fn()}
        onResetColumns={vi.fn()}
      />
    );

    const startInput = screen.getByLabelText("Data inicial");
    const endInput = screen.getByLabelText("Data final");
    fireEvent.change(startInput, { target: { value: "2026-12-01" } });
    fireEvent.change(endInput, { target: { value: "2026-12-15" } });
    expect(onStartDateChange).toHaveBeenCalledWith("2026-12-01");
    expect(onEndDateChange).toHaveBeenCalledWith("2026-12-15");
  });

  it("destaca linhas da MetaDataTable atingidas por regras automáticas de Escala e Stop-Loss", () => {
    const tableData: MetaLevelResponse = {
      items: [
        {
          id: 10,
          external_id: "adset_scale",
          name: "CJ04_campeao",
          status: "ACTIVE",
          budget_cents: 5000,
          last_sync_at: null,
          sales_count: 4,
          cpa_cents: 1700,
          spend_cents: 6800,
          revenue_cents: 20400,
          profit_cents: 13600,
          roas: 3.0,
          impressions: 1000,
          clicks: 30,
          rule_alerts: [
            {
              rule_id: 1,
              rule_name: "Alerta de Escala: ROAS >= 2.5x",
              condition_type: "roas_above",
              action_type: "notify",
              date_window: "last_3d",
              reason: "ROAS em 3.00x (>= 2.50x) com 4 venda(s) — pronto para escala.",
            },
          ],
        },
        {
          id: 11,
          external_id: "adset_stop",
          name: "CJ10_sem_vendas",
          status: "ACTIVE",
          budget_cents: 5000,
          last_sync_at: null,
          sales_count: 0,
          cpa_cents: null,
          spend_cents: 6000,
          revenue_cents: 0,
          profit_cents: -6000,
          roas: 0,
          impressions: 1000,
          clicks: 20,
          rule_alerts: [
            {
              rule_id: 2,
              rule_name: "Stop-Loss R$50",
              condition_type: "spend_no_sales",
              action_type: "pause_and_notify",
              date_window: "last_3d",
              reason: "Gastou R$ 60,00 (>= R$ 50,00) com 0 vendas no período.",
            },
          ],
        },
      ],
      total: 2,
      page: 1,
      limit: 20,
      total_pages: 1,
      summary: {
        budget_cents: 10000,
        sales_count: 4,
        cpa_cents: 3200,
        spend_cents: 12800,
        revenue_cents: 20400,
        profit_cents: 7600,
        roas: 1.59,
      },
    };

    render(
      <MetaDataTable
        level="adsets"
        tabLabel="Conjuntos"
        tabPlural="CONJUNTOS"
        tableData={tableData}
        loading={false}
        page={1}
        sortBy="spend"
        sortDir="desc"
        togglingId={null}
        visibleColumns={DEFAULT_META_COLUMNS}
        onSort={vi.fn()}
        onDrillDown={vi.fn()}
        onToggleStatus={vi.fn()}
        onEditBudget={vi.fn()}
        onPageChange={vi.fn()}
      />
    );

    const scaleBadge = screen.getByText("Escala");
    const stopBadge = screen.getByText("Stop-Loss");
    expect(scaleBadge).toBeInTheDocument();
    expect(stopBadge).toBeInTheDocument();
    expect(scaleBadge.closest("tr")?.className).toContain("border-l-emerald-500");
    expect(stopBadge.closest("tr")?.className).toContain("border-l-red-500");
  });
});
