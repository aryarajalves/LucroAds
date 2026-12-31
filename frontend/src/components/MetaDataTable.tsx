import React, { useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Eye,
  EyeOff,
  GripVertical,
  Loader2,
  PlayCircle,
  Sparkles,
} from "lucide-react";

import { MetaLevel, MetaLevelResponse, MetaRow, MetaRuleAlert } from "../types/api";
import { useDragScroll } from "../hooks/useDragScroll";
import { MetaColumnKey, normalizeColumnOrder } from "./MetaColumnsMenu";
import {
  CATEGORY_BADGE,
  formatMetaStatusLabel,
  META_METRIC_COLUMNS,
  MetaSortKey,
} from "./metaTableColumns";

export type { MetaSortKey } from "./metaTableColumns";

const RULE_ALERT_STYLE: Record<
  string,
  { priority: number; label: string; rowCls: string; badgeCls: string; icon: "scale" | "warn" }
> = {
  spend_no_sales: {
    priority: 3,
    label: "Stop-Loss",
    rowCls: "bg-red-50/70 hover:bg-red-50 border-l-4 border-l-red-500",
    badgeCls: "bg-red-100 text-red-700 border border-red-200",
    icon: "warn",
  },
  cpa_above: {
    priority: 2,
    label: "CPA alto",
    rowCls: "bg-amber-50/70 hover:bg-amber-50 border-l-4 border-l-amber-500",
    badgeCls: "bg-amber-100 text-amber-800 border border-amber-200",
    icon: "warn",
  },
  roas_above: {
    priority: 1,
    label: "Escala",
    rowCls: "bg-emerald-50/70 hover:bg-emerald-50 border-l-4 border-l-emerald-500",
    badgeCls: "bg-emerald-100 text-emerald-700 border border-emerald-200",
    icon: "scale",
  },
};

function getPrimaryRuleAlert(alerts?: MetaRuleAlert[]): MetaRuleAlert | null {
  if (!alerts || alerts.length === 0) return null;
  return [...alerts].sort(
    (a, b) =>
      (RULE_ALERT_STYLE[b.condition_type]?.priority ?? 0) -
      (RULE_ALERT_STYLE[a.condition_type]?.priority ?? 0)
  )[0];
}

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
  columnOrder?: MetaColumnKey[];
  onReorderColumns?: (sourceKey: MetaColumnKey, targetKey: MetaColumnKey) => void;
  onSort: (col: MetaSortKey) => void;
  onDrillDown: (row: { id: number; name: string }) => void;
  onToggleStatus: (row: MetaRow) => void;
  onEditBudget: (row: MetaRow) => void;
  onCycleCategory?: (row: MetaRow) => void;
  onToggleHidden?: (row: MetaRow) => void;
  onPreviewAd?: (row: MetaRow) => void;
  onPageChange: (nextPage: number) => void;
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
  columnOrder,
  onReorderColumns,
  onSort,
  onDrillDown,
  onToggleStatus,
  onEditBudget,
  onCycleCategory,
  onToggleHidden,
  onPreviewAd,
  onPageChange,
}) => {
  const [draggedCol, setDraggedCol] = useState<MetaColumnKey | null>(null);
  const [dragOverCol, setDragOverCol] = useState<MetaColumnKey | null>(null);
  const { containerRef: scrollRef, isGrabbing, onMouseDown: handleScrollMouseDown } =
    useDragScroll<HTMLDivElement>();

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

  const colByKey = new Map(META_METRIC_COLUMNS.map((c) => [c.key, c]));
  const orderedKeys = normalizeColumnOrder(columnOrder);
  const activeCols = orderedKeys
    .filter((k) => visibleColumns[k])
    .map((k) => colByKey.get(k)!)
    .filter(Boolean);
  const colCount = 2 + activeCols.length;

  return (
    <>
      <div
        ref={scrollRef}
        onMouseDown={handleScrollMouseDown}
        className={`overflow-x-auto ${isGrabbing ? "cursor-grabbing select-none" : "cursor-grab"}`}
      >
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
              {activeCols.map((col) => {
                const isRight = col.align !== "left";
                const isOver = dragOverCol === col.key && draggedCol !== col.key;
                const isDragging = draggedCol === col.key;
                return (
                  <th
                    key={col.key}
                    draggable={Boolean(onReorderColumns)}
                    title={onReorderColumns ? "Arraste para reordenar esta coluna" : undefined}
                    onDragStart={(e) => {
                      if (!onReorderColumns) return;
                      setDraggedCol(col.key);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", col.key);
                    }}
                    onDragOver={(e) => {
                      if (!onReorderColumns) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      if (dragOverCol !== col.key) setDragOverCol(col.key);
                    }}
                    onDrop={(e) => {
                      if (!onReorderColumns) return;
                      e.preventDefault();
                      const src = (draggedCol || e.dataTransfer.getData("text/plain")) as MetaColumnKey;
                      if (src && src !== col.key) onReorderColumns(src, col.key);
                      setDraggedCol(null);
                      setDragOverCol(null);
                    }}
                    onDragEnd={() => {
                      setDraggedCol(null);
                      setDragOverCol(null);
                    }}
                    className={`px-3 py-3 font-semibold whitespace-nowrap select-none transition-colors ${
                      isRight ? "text-right" : ""
                    } ${onReorderColumns ? "cursor-grab active:cursor-grabbing" : ""} ${
                      isOver ? "bg-blue-50 ring-1 ring-inset ring-blue-300" : ""
                    } ${isDragging ? "opacity-50" : ""}`}
                  >
                    <div className={`inline-flex items-center gap-1 ${isRight ? "justify-end" : ""}`}>
                      {onReorderColumns && (
                        <GripVertical className="w-3 h-3 text-slate-300 shrink-0" />
                      )}
                      {col.sortKey ? (
                        <button
                          type="button"
                          onClick={() => onSort(col.sortKey!)}
                          className={`group inline-flex items-center gap-1 hover:text-slate-800 ${isRight ? "justify-end" : ""}`}
                        >
                          <span>{col.label}</span>
                          {renderSortIcon(col.sortKey)}
                        </button>
                      ) : (
                        <span>{col.label}</span>
                      )}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100">
            <tr className="bg-slate-50/70 font-semibold text-slate-800">
              <td className="px-3 py-2.5 text-slate-400 whitespace-nowrap">N/A</td>
              <td className="px-3 py-2.5 whitespace-nowrap">
                {tableData?.total ?? 0} {tabPlural}
              </td>
              {activeCols.map((col) => (
                <td
                  key={col.key}
                  className={`px-3 py-2.5 whitespace-nowrap ${col.align !== "left" ? "text-right" : ""}`}
                >
                  {col.renderSummary(tableData?.summary)}
                </td>
              ))}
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
                const isNonSales = level === "campaigns" && catKey !== "sales";
                const ruleAlerts = row.rule_alerts || [];
                const primaryAlert = getPrimaryRuleAlert(ruleAlerts);
                const alertStyle = primaryAlert ? RULE_ALERT_STYLE[primaryAlert.condition_type] : null;
                const alertTooltip = ruleAlerts
                  .map((a) => `${a.rule_name}: ${a.reason}`)
                  .join("\n");

                return (
                  <tr
                    key={row.id}
                    className={`transition-colors ${
                      row.is_hidden
                        ? "opacity-60 bg-slate-50/40 hover:bg-slate-50/60"
                        : alertStyle
                        ? alertStyle.rowCls
                        : "hover:bg-slate-50/60"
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
                          <span className={`text-xs font-medium ${isActive ? "text-emerald-700" : "text-slate-500"}`}>
                            {isToggling ? "..." : formatMetaStatusLabel(row.status)}
                          </span>
                        </button>
                      ) : (
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                            isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {formatMetaStatusLabel(row.status)}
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
                        ) : onPreviewAd ? (
                          <button
                            type="button"
                            onClick={() => onPreviewAd(row)}
                            title="Clique para visualizar o vídeo/criativo deste anúncio"
                            className="inline-flex items-center gap-1.5 text-left hover:text-blue-600 hover:underline min-w-0 group"
                          >
                            <PlayCircle className="w-4 h-4 text-blue-500 group-hover:text-blue-700 shrink-0" />
                            <span className="truncate">{row.name}</span>
                          </button>
                        ) : (
                          <span className="truncate">{row.name}</span>
                        )}
                        {primaryAlert && alertStyle && (
                          <span
                            title={alertTooltip}
                            className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${alertStyle.badgeCls}`}
                          >
                            {alertStyle.icon === "scale" ? (
                              <Sparkles className="w-3 h-3" />
                            ) : (
                              <AlertTriangle className="w-3 h-3" />
                            )}
                            <span>{alertStyle.label}</span>
                            {ruleAlerts.length > 1 && <span>+{ruleAlerts.length - 1}</span>}
                          </span>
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
                            aria-label={row.is_hidden ? `Reexibir ${row.name}` : `Ocultar ${row.name}`}
                            className={`shrink-0 p-1 rounded transition-colors ${
                              row.is_hidden
                                ? "text-amber-600 hover:bg-amber-50"
                                : "text-slate-300 hover:text-slate-600 hover:bg-slate-100"
                            }`}
                          >
                            {row.is_hidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                          </button>
                        )}
                      </div>
                    </td>

                    {activeCols.map((col) => (
                      <td
                        key={col.key}
                        className={`px-3 py-2.5 whitespace-nowrap ${
                          col.align !== "left" ? "text-right" : ""
                        } ${col.rowClassName ? col.rowClassName(row, isNonSales) : "text-slate-700"}`}
                      >
                        {col.renderRow(row, { canEditBudget, isNonSales, onEditBudget })}
                      </td>
                    ))}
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
