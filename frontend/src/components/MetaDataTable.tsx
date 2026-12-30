import React from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Eye, EyeOff, Loader2, Pencil } from "lucide-react";

import { formatBRL, formatDateTimeBR } from "../lib/api";
import { MetaLevel, MetaLevelResponse, MetaRow } from "../types/api";
import { MetaColumnKey } from "./MetaColumnsMenu";

const CATEGORY_BADGE: Record<string, { label: string; cls: string }> = {
  sales: { label: "Vendas", cls: "bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100" },
  leads: { label: "Leads", cls: "bg-purple-50 text-purple-700 border border-purple-200 hover:bg-purple-100" },
  content: { label: "Conteúdo", cls: "bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100" },
};

export type MetaSortKey =
  | "status"
  | "name"
  | "budget"
  | "sales"
  | "spend"
  | "revenue"
  | "profit"
  | "roas";

interface MetaDataTableProps {
  level: MetaLevel;
  tabLabel: string;
  tabPlural: string;
  tableData: MetaLevelResponse | null;
  loading: boolean;
  page: number;
  sortBy: MetaSortKey;
  sortDir: "asc" | "desc";
  togglingId: number | null;
  visibleColumns: Record<MetaColumnKey, boolean>;
  onSort: (col: MetaSortKey) => void;
  onDrillDown: (row: { id: number; name: string }) => void;
  onToggleStatus: (row: MetaRow) => void;
  onEditBudget: (row: MetaRow) => void;
  onCycleCategory?: (row: MetaRow) => void;
  onToggleHidden?: (row: MetaRow) => void;
  onPageChange: (nextPage: number) => void;
}

function formatStatusLabel(status: string): string {
  if (status === "ACTIVE") return "Ativa";
  if (status === "PAUSED") return "Pausada";
  return status;
}

export const MetaDataTable: React.FC<MetaDataTableProps> = ({
  level,
  tabLabel,
  tabPlural,
  tableData,
  loading,
  page,
  sortBy,
  sortDir,
  togglingId,
  visibleColumns,
  onSort,
  onDrillDown,
  onToggleStatus,
  onEditBudget,
  onCycleCategory,
  onToggleHidden,
  onPageChange,
}) => {
  const renderSortIcon = (col: MetaSortKey) => {
    if (sortBy !== col) {
      return <ArrowUpDown className="w-3 h-3 text-slate-300 group-hover:text-slate-500" />;
    }
    return sortDir === "desc" ? (
      <ArrowDown className="w-3 h-3 text-blue-600" />
    ) : (
      <ArrowUp className="w-3 h-3 text-blue-600" />
    );
  };

  const colCount =
    2 + Object.values(visibleColumns).filter(Boolean).length;

  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-3 py-3 font-semibold whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onSort("status")}
                  className="group inline-flex items-center gap-1 hover:text-slate-800"
                >
                  <span>Status</span>
                  {renderSortIcon("status")}
                </button>
              </th>
              <th className="px-3 py-3 font-semibold whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onSort("name")}
                  className="group inline-flex items-center gap-1 hover:text-slate-800"
                >
                  <span>{tabLabel}</span>
                  {renderSortIcon("name")}
                </button>
              </th>
              {visibleColumns.budget && (
                <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onSort("budget")}
                    className="group inline-flex items-center gap-1 hover:text-slate-800 justify-end"
                  >
                    <span>Orçamento</span>
                    {renderSortIcon("budget")}
                  </button>
                </th>
              )}
              {visibleColumns.last_sync && (
                <th className="px-3 py-3 font-semibold whitespace-nowrap">Últ. Atualização</th>
              )}
              {visibleColumns.sales && (
                <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onSort("sales")}
                    className="group inline-flex items-center gap-1 hover:text-slate-800"
                  >
                    <span>Vendas</span>
                    {renderSortIcon("sales")}
                  </button>
                </th>
              )}
              {visibleColumns.cpa && (
                <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">CPA</th>
              )}
              {visibleColumns.spend && (
                <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onSort("spend")}
                    className="group inline-flex items-center gap-1 hover:text-slate-800"
                  >
                    <span>Gastos</span>
                    {renderSortIcon("spend")}
                  </button>
                </th>
              )}
              {visibleColumns.revenue && (
                <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onSort("revenue")}
                    className="group inline-flex items-center gap-1 hover:text-slate-800"
                  >
                    <span>Faturamento</span>
                    {renderSortIcon("revenue")}
                  </button>
                </th>
              )}
              {visibleColumns.profit && (
                <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onSort("profit")}
                    className="group inline-flex items-center gap-1 hover:text-slate-800"
                  >
                    <span>Lucro</span>
                    {renderSortIcon("profit")}
                  </button>
                </th>
              )}
              {visibleColumns.roas && (
                <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onSort("roas")}
                    className="group inline-flex items-center gap-1 hover:text-slate-800"
                  >
                    <span>ROAS</span>
                    {renderSortIcon("roas")}
                  </button>
                </th>
              )}
              {visibleColumns.impressions && (
                <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">Impressões</th>
              )}
              {visibleColumns.clicks && (
                <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">Cliques</th>
              )}
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100">
            <tr className="bg-slate-50/70 font-semibold text-slate-800">
              <td className="px-3 py-2.5 text-slate-400 whitespace-nowrap">N/A</td>
              <td className="px-3 py-2.5 whitespace-nowrap">
                {tableData?.total ?? 0} {tabPlural}
              </td>
              {visibleColumns.budget && (
                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                  {formatBRL(tableData?.summary.budget_cents ?? 0)}
                </td>
              )}
              {visibleColumns.last_sync && (
                <td className="px-3 py-2.5 text-slate-400 whitespace-nowrap">N/A</td>
              )}
              {visibleColumns.sales && (
                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                  {tableData?.summary.sales_count ?? 0}
                </td>
              )}
              {visibleColumns.cpa && (
                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                  {tableData?.summary.cpa_cents != null
                    ? formatBRL(tableData.summary.cpa_cents)
                    : "N/A"}
                </td>
              )}
              {visibleColumns.spend && (
                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                  {formatBRL(tableData?.summary.spend_cents ?? 0)}
                </td>
              )}
              {visibleColumns.revenue && (
                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                  {formatBRL(tableData?.summary.revenue_cents ?? 0)}
                </td>
              )}
              {visibleColumns.profit && (
                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                  {formatBRL(tableData?.summary.profit_cents ?? 0)}
                </td>
              )}
              {visibleColumns.roas && (
                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                  {tableData?.summary.roas != null
                    ? `${tableData.summary.roas.toFixed(2)}x`
                    : "N/A"}
                </td>
              )}
              {visibleColumns.impressions && (
                <td className="px-3 py-2.5 text-right text-slate-400 whitespace-nowrap">—</td>
              )}
              {visibleColumns.clicks && (
                <td className="px-3 py-2.5 text-right text-slate-400 whitespace-nowrap">—</td>
              )}
            </tr>

            {loading ? (
              <tr>
                <td colSpan={colCount} className="px-4 py-10 text-center text-slate-400">
                  <Loader2 className="w-5 h-5 animate-spin inline mr-2" />
                  Carregando...
                </td>
              </tr>
            ) : !tableData || tableData.items.length === 0 ? (
              <tr>
                <td colSpan={colCount} className="px-4 py-10 text-center text-slate-400">
                  Nenhum registro encontrado para os filtros selecionados.
                </td>
              </tr>
            ) : (
              tableData.items.map((row) => {
                const isActive = row.status === "ACTIVE";
                const canToggle = level !== "accounts" && (row.status === "ACTIVE" || row.status === "PAUSED");
                const canEditBudget = level === "campaigns" || level === "adsets";
                const isToggling = togglingId === row.id;
                const catKey = row.category || "sales";
                const catBadge = CATEGORY_BADGE[catKey] || CATEGORY_BADGE.sales;
                const isNonSalesCampaign = level === "campaigns" && catKey !== "sales";

                return (
                  <tr
                    key={row.id}
                    className={`hover:bg-slate-50/60 transition-colors ${
                      row.is_hidden ? "opacity-60 bg-slate-50/40" : ""
                    }`}
                  >
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {canToggle ? (
                        <button
                          type="button"
                          disabled={isToggling}
                          onClick={() => onToggleStatus(row)}
                          title={isActive ? "Clique para pausar na Meta Ads" : "Clique para ativar na Meta Ads"}
                          className="inline-flex items-center gap-2 group disabled:opacity-60"
                        >
                          <span
                            className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                              isActive ? "bg-emerald-500" : "bg-slate-300"
                            }`}
                          >
                            <span
                              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                                isActive ? "translate-x-4" : "translate-x-1"
                              }`}
                            />
                          </span>
                          <span
                            className={`text-xs font-medium ${
                              isActive ? "text-emerald-700" : "text-slate-500"
                            }`}
                          >
                            {isToggling ? "..." : formatStatusLabel(row.status)}
                          </span>
                        </button>
                      ) : (
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                            isActive
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {formatStatusLabel(row.status)}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-slate-800 max-w-[260px]">
                      <div className="flex items-center gap-2 min-w-0">
                        {level !== "ads" ? (
                          <button
                            type="button"
                            onClick={() => onDrillDown(row)}
                            title="Clique para abrir o próximo nível"
                            className="text-left hover:text-blue-600 hover:underline truncate"
                          >
                            {row.name}
                          </button>
                        ) : (
                          <span className="truncate">{row.name}</span>
                        )}
                        {level === "campaigns" && onCycleCategory && (
                          <button
                            type="button"
                            onClick={() => onCycleCategory(row)}
                            title="Clique para alterar a categoria (Vendas / Leads / Conteúdo)"
                            className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold transition-colors ${catBadge.cls}`}
                          >
                            {catBadge.label}
                          </button>
                        )}
                        {level === "campaigns" && onToggleHidden && (
                          <button
                            type="button"
                            onClick={() => onToggleHidden(row)}
                            title={
                              row.is_hidden
                                ? "Reexibir campanha no painel"
                                : "Ocultar campanha do painel (não pausa na Meta)"
                            }
                            aria-label={
                              row.is_hidden ? `Reexibir ${row.name}` : `Ocultar ${row.name}`
                            }
                            className={`shrink-0 p-1 rounded transition-colors ${
                              row.is_hidden
                                ? "text-amber-600 hover:bg-amber-50"
                                : "text-slate-300 hover:text-slate-600 hover:bg-slate-100"
                            }`}
                          >
                            {row.is_hidden ? (
                              <Eye className="w-3.5 h-3.5" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </td>
                    {visibleColumns.budget && (
                      <td className="px-3 py-2.5 text-right text-slate-700 whitespace-nowrap">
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
                      </td>
                    )}
                    {visibleColumns.last_sync && (
                      <td className="px-3 py-2.5 text-xs text-slate-500 whitespace-nowrap">
                        {formatDateTimeBR(row.last_sync_at)}
                      </td>
                    )}
                    {visibleColumns.sales && (
                      <td className="px-3 py-2.5 text-right text-slate-700 whitespace-nowrap">
                        {row.sales_count}
                      </td>
                    )}
                    {visibleColumns.cpa && (
                      <td className="px-3 py-2.5 text-right text-slate-700 whitespace-nowrap">
                        {row.cpa_cents != null ? formatBRL(row.cpa_cents) : "N/A"}
                      </td>
                    )}
                    {visibleColumns.spend && (
                      <td className="px-3 py-2.5 text-right text-slate-700 whitespace-nowrap">
                        {formatBRL(row.spend_cents)}
                      </td>
                    )}
                    {visibleColumns.revenue && (
                      <td className="px-3 py-2.5 text-right text-slate-700 whitespace-nowrap">
                        {formatBRL(row.revenue_cents)}
                      </td>
                    )}
                    {visibleColumns.profit && (
                      <td
                        className={`px-3 py-2.5 text-right font-medium whitespace-nowrap ${
                          isNonSalesCampaign && row.sales_count === 0
                            ? "text-slate-500"
                            : row.profit_cents > 0
                              ? "text-emerald-600"
                              : row.profit_cents < 0
                                ? "text-red-600"
                                : "text-slate-700"
                        }`}
                      >
                        {formatBRL(row.profit_cents)}
                      </td>
                    )}
                    {visibleColumns.roas && (
                      <td className="px-3 py-2.5 text-right font-medium text-slate-800 whitespace-nowrap">
                        {isNonSalesCampaign && row.sales_count === 0
                          ? "—"
                          : row.roas != null
                            ? `${row.roas.toFixed(2)}x`
                            : "N/A"}
                      </td>
                    )}
                    {visibleColumns.impressions && (
                      <td className="px-3 py-2.5 text-right text-slate-600 whitespace-nowrap">
                        {row.impressions.toLocaleString("pt-BR")}
                      </td>
                    )}
                    {visibleColumns.clicks && (
                      <td className="px-3 py-2.5 text-right text-slate-600 whitespace-nowrap">
                        {row.clicks.toLocaleString("pt-BR")}
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {tableData && tableData.total_pages > 1 && (
        <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span>
            Página {tableData.page} de {tableData.total_pages} ({tableData.total} itens)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => onPageChange(Math.max(1, page - 1))}
              className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
            >
              Anterior
            </button>
            <button
              type="button"
              disabled={page >= tableData.total_pages}
              onClick={() => onPageChange(page + 1)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
            >
              Próxima
            </button>
          </div>
        </div>
      )}
    </>
  );
};
