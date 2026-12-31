import React from "react";
import { Pencil } from "lucide-react";

import { formatBRL, formatDateTimeBR } from "../lib/api";
import { MetaLevelResponse, MetaRow } from "../types/api";
import { MetaColumnKey } from "./MetaColumnsMenu";

export const CATEGORY_BADGE: Record<string, { label: string; cls: string }> = {
  sales: { label: "Vendas", cls: "bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100" },
  leads: { label: "Leads", cls: "bg-purple-50 text-purple-700 border border-purple-200 hover:bg-purple-100" },
  content: { label: "Conteúdo", cls: "bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100" },
};

export type MetaSortKey =
  | "status"
  | "name"
  | "budget"
  | "sales"
  | "pending_sales"
  | "order_bumps"
  | "order_bump_revenue"
  | "spend"
  | "revenue"
  | "profit"
  | "roas"
  | "cpc"
  | "ctr"
  | "cpm"
  | "frequency"
  | "hook_rate"
  | "hold_rate"
  | "landing_page_views"
  | "cost_per_view"
  | "initiate_checkout"
  | "cost_per_ic";

export interface MetaColumnDef {
  key: MetaColumnKey;
  label: string;
  sortKey?: MetaSortKey;
  align?: "left" | "right";
  renderSummary: (s: MetaLevelResponse["summary"] | undefined) => React.ReactNode;
  renderRow: (
    row: MetaRow,
    ctx: { canEditBudget: boolean; isNonSales: boolean; onEditBudget: (r: MetaRow) => void }
  ) => React.ReactNode;
  rowClassName?: (row: MetaRow, isNonSales: boolean) => string;
}

const fmtOptBRL = (v?: number | null) => (v != null ? formatBRL(v) : "N/A");
const fmtOptPct = (v?: number | null) => (v != null ? `${v.toFixed(2).replace(".", ",")}%` : "N/A");
const fmtOptDec = (v?: number | null) => (v != null ? v.toFixed(2).replace(".", ",") : "N/A");
const fmtInt = (v?: number | null) => (v ?? 0).toLocaleString("pt-BR");

export function formatMetaStatusLabel(status: string): string {
  if (status === "ACTIVE") return "Ativa";
  if (status === "PAUSED") return "Pausada";
  return status;
}

export const META_METRIC_COLUMNS: MetaColumnDef[] = [
  {
    key: "budget",
    label: "Orçamento",
    sortKey: "budget",
    renderSummary: (s) => formatBRL(s?.budget_cents ?? 0),
    renderRow: (row, { canEditBudget, onEditBudget }) => (
      <div className="inline-flex items-center justify-end gap-1">
        <span>{formatBRL(row.budget_cents)}</span>
        {canEditBudget && (
          <button
            type="button"
            onClick={() => onEditBudget(row)}
            title="Editar orçamento diário na Meta Ads"
            aria-label={`Editar orçamento de ${row.name}`}
            className="p-1 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    ),
  },
  {
    key: "last_sync",
    label: "Últ. Atualização",
    align: "left",
    renderSummary: () => <span className="text-slate-400">N/A</span>,
    renderRow: (row) => <span className="text-xs text-slate-500">{formatDateTimeBR(row.last_sync_at)}</span>,
  },
  {
    key: "sales",
    label: "Vendas",
    sortKey: "sales",
    renderSummary: (s) => s?.sales_count ?? 0,
    renderRow: (row) => row.sales_count,
  },
  {
    key: "pending_sales",
    label: "Pendentes (PIX)",
    sortKey: "pending_sales",
    renderSummary: (s) => (
      <span title={`Potencial pendente: ${formatBRL(s?.pending_revenue_cents ?? 0)}`}>
        {s?.pending_sales_count ?? 0}
      </span>
    ),
    renderRow: (row) => (
      <span title={`Potencial pendente: ${formatBRL(row.pending_revenue_cents ?? 0)}`}>
        {row.pending_sales_count ?? 0}
      </span>
    ),
    rowClassName: (row) =>
      (row.pending_sales_count ?? 0) > 0 ? "font-medium text-amber-600" : "text-slate-400",
  },
  {
    key: "order_bumps",
    label: "Order Bumps",
    sortKey: "order_bumps",
    renderSummary: (s) => s?.order_bump_count ?? 0,
    renderRow: (row) => row.order_bump_count ?? 0,
    rowClassName: (row) => ((row.order_bump_count ?? 0) > 0 ? "font-medium text-indigo-700" : "text-slate-500"),
  },
  {
    key: "order_bump_revenue",
    label: "Fat. OB",
    sortKey: "order_bump_revenue",
    renderSummary: (s) => formatBRL(s?.order_bump_revenue_cents ?? 0),
    renderRow: (row) => formatBRL(row.order_bump_revenue_cents ?? 0),
    rowClassName: (row) =>
      (row.order_bump_revenue_cents ?? 0) > 0 ? "font-medium text-indigo-700" : "text-slate-500",
  },
  {
    key: "cpa",
    label: "CPA",
    renderSummary: (s) => fmtOptBRL(s?.cpa_cents),
    renderRow: (row) => fmtOptBRL(row.cpa_cents),
  },
  {
    key: "spend",
    label: "Gastos",
    sortKey: "spend",
    renderSummary: (s) => formatBRL(s?.spend_cents ?? 0),
    renderRow: (row) => formatBRL(row.spend_cents),
  },
  {
    key: "revenue",
    label: "Faturamento",
    sortKey: "revenue",
    renderSummary: (s) => formatBRL(s?.revenue_cents ?? 0),
    renderRow: (row) => formatBRL(row.revenue_cents),
  },
  {
    key: "profit",
    label: "Lucro",
    sortKey: "profit",
    renderSummary: (s) => formatBRL(s?.profit_cents ?? 0),
    renderRow: (row) => formatBRL(row.profit_cents),
    rowClassName: (row, isNonSales) =>
      `font-medium ${
        isNonSales && row.sales_count === 0
          ? "text-slate-500"
          : row.profit_cents > 0
            ? "text-emerald-600"
            : row.profit_cents < 0
              ? "text-red-600"
              : "text-slate-700"
      }`,
  },
  {
    key: "roas",
    label: "ROAS",
    sortKey: "roas",
    renderSummary: (s) => (s?.roas != null ? `${s.roas.toFixed(2)}x` : "N/A"),
    renderRow: (row, { isNonSales }) =>
      isNonSales && row.sales_count === 0 ? "—" : row.roas != null ? `${row.roas.toFixed(2)}x` : "N/A",
    rowClassName: () => "font-medium text-slate-800",
  },
  {
    key: "cpc",
    label: "CPC",
    sortKey: "cpc",
    renderSummary: (s) => fmtOptBRL(s?.cpc_cents),
    renderRow: (row) => fmtOptBRL(row.cpc_cents),
  },
  {
    key: "ctr",
    label: "CTR",
    sortKey: "ctr",
    renderSummary: (s) => fmtOptPct(s?.ctr_percent),
    renderRow: (row) => fmtOptPct(row.ctr_percent),
  },
  {
    key: "cpm",
    label: "CPM",
    sortKey: "cpm",
    renderSummary: (s) => fmtOptBRL(s?.cpm_cents),
    renderRow: (row) => fmtOptBRL(row.cpm_cents),
  },
  {
    key: "frequency",
    label: "Frequência",
    sortKey: "frequency",
    renderSummary: (s) => fmtOptDec(s?.frequency),
    renderRow: (row) => fmtOptDec(row.frequency),
    rowClassName: (row) =>
      row.frequency != null && row.frequency >= 3 ? "font-medium text-amber-600" : "text-slate-700",
  },
  {
    key: "hook_rate",
    label: "Hook Rate",
    sortKey: "hook_rate",
    renderSummary: (s) => fmtOptPct(s?.hook_rate_percent),
    renderRow: (row) => fmtOptPct(row.hook_rate_percent),
    rowClassName: (row) =>
      row.hook_rate_percent != null && row.hook_rate_percent >= 30
        ? "font-medium text-emerald-600"
        : "text-slate-700",
  },
  {
    key: "hold_rate",
    label: "Hold Rate",
    sortKey: "hold_rate",
    renderSummary: (s) => fmtOptPct(s?.hold_rate_percent),
    renderRow: (row) => fmtOptPct(row.hold_rate_percent),
    rowClassName: (row) =>
      row.hold_rate_percent != null && row.hold_rate_percent >= 25
        ? "font-medium text-emerald-600"
        : "text-slate-700",
  },
  {
    key: "landing_page_views",
    label: "Views Página",
    sortKey: "landing_page_views",
    renderSummary: (s) => fmtInt(s?.landing_page_views),
    renderRow: (row) => fmtInt(row.landing_page_views),
  },
  {
    key: "cost_per_view",
    label: "Custo / View",
    sortKey: "cost_per_view",
    renderSummary: (s) => fmtOptBRL(s?.cost_per_view_cents),
    renderRow: (row) => fmtOptBRL(row.cost_per_view_cents),
  },
  {
    key: "initiate_checkout",
    label: "Init. Checkout",
    sortKey: "initiate_checkout",
    renderSummary: (s) => fmtInt(s?.initiate_checkout),
    renderRow: (row) => fmtInt(row.initiate_checkout),
  },
  {
    key: "cost_per_ic",
    label: "Custo / IC",
    sortKey: "cost_per_ic",
    renderSummary: (s) => fmtOptBRL(s?.cost_per_ic_cents),
    renderRow: (row) => fmtOptBRL(row.cost_per_ic_cents),
  },
  {
    key: "impressions",
    label: "Impressões",
    renderSummary: (s) => fmtInt(s?.impressions),
    renderRow: (row) => fmtInt(row.impressions),
    rowClassName: () => "text-slate-600",
  },
  {
    key: "clicks",
    label: "Cliques",
    renderSummary: (s) => fmtInt(s?.clicks),
    renderRow: (row) => fmtInt(row.clicks),
    rowClassName: () => "text-slate-600",
  },
];
