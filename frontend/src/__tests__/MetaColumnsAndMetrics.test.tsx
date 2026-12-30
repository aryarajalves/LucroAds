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
          cpa_cents: 5000,
          spend_cents: 10000,
          revenue_cents: 30000,
          profit_cents: 20000,
          roas: 3.0,
          impressions: 2000,
          clicks: 50,
          link_clicks: 50,
          cpc_cents: 200,
          ctr_percent: 2.5,
          cpm_cents: 5000,
          landing_page_views: 40,
          cost_per_view_cents: 250,
          initiate_checkout: 10,
          cost_per_ic_cents: 1000,
        },
      ],
      total: 1,
      page: 1,
      limit: 20,
      total_pages: 1,
      summary: {
        budget_cents: 5000,
        sales_count: 2,
        cpa_cents: 5000,
        spend_cents: 10000,
        revenue_cents: 30000,
        profit_cents: 20000,
        roas: 3.0,
        impressions: 2000,
        clicks: 50,
        cpc_cents: 200,
        ctr_percent: 2.5,
        cpm_cents: 5000,
        landing_page_views: 40,
        cost_per_view_cents: 250,
        initiate_checkout: 10,
        cost_per_ic_cents: 1000,
      },
    };

    const allOn = {
      ...DEFAULT_META_COLUMNS,
      cpc: true,
      ctr: true,
      cpm: true,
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
});
