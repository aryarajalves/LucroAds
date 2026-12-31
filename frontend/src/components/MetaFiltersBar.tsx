import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  ShoppingBag,
  SlidersHorizontal,
} from "lucide-react";

import { formatDateTimeBR } from "../lib/api";
import { CustomDateRangeInputs } from "./CustomDateRangeInputs";
import { MetaColumnKey, MetaColumnsMenu } from "./MetaColumnsMenu";
import { SearchableSelect } from "./SearchableSelect";

const MORE_INFO_STORAGE_KEY = "lucroads_meta_more_info_open_v1";

const PERIOD_OPTIONS = [
  { value: "today", label: "Hoje" },
  { value: "yesterday", label: "Ontem" },
  { value: "last_7d", label: "Últimos 7 dias" },
  { value: "last_30d", label: "Últimos 30 dias" },
  { value: "this_month", label: "Mês atual" },
  { value: "last_month", label: "Mês passado" },
  { value: "custom", label: "Personalizado" },
];

const STATUS_OPTIONS = [
  { value: "ALL", label: "Todos" },
  { value: "ACTIVE", label: "Ativos" },
  { value: "INACTIVE", label: "Desativados" },
];

const CATEGORY_OPTIONS = [
  { value: "ALL", label: "Todas" },
  { value: "sales", label: "Vendas" },
  { value: "leads", label: "Leads" },
  { value: "content", label: "Conteúdo" },
];

const SYNC_DAYS_OPTIONS = [
  { value: "7", label: "Sync: 7 dias" },
  { value: "30", label: "Sync: 30 dias" },
  { value: "90", label: "Sync: 90 dias" },
];

interface MetaFiltersBarProps {
  showCategoryControls: boolean;
  lastSyncAt: string | null;
  syncDays: string;
  syncing: boolean;
  search: string;
  statusFilter: string;
  categoryFilter: string;
  includeHidden: boolean;
  onlyWithSales: boolean;
  preset: string;
  startDate?: string;
  endDate?: string;
  adAccountId: string;
  productId: string;
  accountOptions: { value: string; label: string }[];
  productOptions: { value: string; label: string }[];
  onSyncDaysChange: (v: string) => void;
  onSync: () => void;
  onSearchChange: (v: string) => void;
  onStatusChange: (v: string) => void;
  onCategoryChange: (v: string) => void;
  onToggleIncludeHidden: () => void;
  onToggleOnlyWithSales: () => void;
  onPresetChange: (v: string) => void;
  onStartDateChange?: (v: string) => void;
  onEndDateChange?: (v: string) => void;
  onAdAccountChange: (v: string) => void;
  onProductChange: (v: string) => void;
  visibleColumns: Record<MetaColumnKey, boolean>;
  columnOrder: MetaColumnKey[];
  onToggleColumn: (key: MetaColumnKey) => void;
  onReorderColumns: (sourceKey: MetaColumnKey, targetKey: MetaColumnKey) => void;
  onResetColumns: () => void;
  viewsSlot?: React.ReactNode;
}

export const MetaFiltersBar: React.FC<MetaFiltersBarProps> = ({
  showCategoryControls,
  lastSyncAt,
  syncDays,
  syncing,
  search,
  statusFilter,
  categoryFilter,
  includeHidden,
  onlyWithSales,
  preset,
  startDate = "",
  endDate = "",
  adAccountId,
  productId,
  accountOptions,
  productOptions,
  onSyncDaysChange,
  onSync,
  onSearchChange,
  onStatusChange,
  onCategoryChange,
  onToggleIncludeHidden,
  onToggleOnlyWithSales,
  onPresetChange,
  onStartDateChange,
  onEndDateChange,
  onAdAccountChange,
  onProductChange,
  visibleColumns,
  columnOrder,
  onToggleColumn,
  onReorderColumns,
  onResetColumns,
  viewsSlot,
}) => {
  const [showMoreInfo, setShowMoreInfo] = useState<boolean>(() => {
    try {
      return localStorage.getItem(MORE_INFO_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(MORE_INFO_STORAGE_KEY, String(showMoreInfo));
    } catch {
      // ignora erro de armazenamento em modo privado
    }
  }, [showMoreInfo]);

  const activeAdvancedCount =
    (search.trim() ? 1 : 0) +
    (statusFilter !== "ALL" ? 1 : 0) +
    (adAccountId ? 1 : 0) +
    (productId ? 1 : 0) +
    (showCategoryControls && categoryFilter !== "ALL" ? 1 : 0) +
    (showCategoryControls && includeHidden ? 1 : 0);

  return (
    <>
      {/* Barra principal compacta — 1 única linha clean */}
      <div className="px-3.5 sm:px-5 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <span
            title={`Última sincronização: ${formatDateTimeBR(lastSyncAt)}`}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full bg-emerald-500 text-white text-xs font-medium shrink-0"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Rastreamento ativo
          </span>

          <div className="flex-1 min-w-[140px] sm:flex-none sm:w-44">
            <SearchableSelect
              value={preset}
              options={PERIOD_OPTIONS}
              onChange={onPresetChange}
            />
          </div>

          {preset === "custom" && onStartDateChange && onEndDateChange && (
            <CustomDateRangeInputs
              startDate={startDate}
              endDate={endDate}
              onStartDateChange={onStartDateChange}
              onEndDateChange={onEndDateChange}
              compact
            />
          )}

          <button
            type="button"
            onClick={onToggleOnlyWithSales}
            aria-pressed={onlyWithSales}
            title="Ocultar do painel tudo que não teve vendas no período"
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
              onlyWithSales
                ? "bg-emerald-50 border-emerald-300 text-emerald-700"
                : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>{onlyWithSales ? "Só com vendas (ativo)" : "Só com vendas"}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {viewsSlot}
          <MetaColumnsMenu
            visibleColumns={visibleColumns}
            columnOrder={columnOrder}
            onToggleColumn={onToggleColumn}
            onReorderColumns={onReorderColumns}
            onResetDefaults={onResetColumns}
          />

          <button
            type="button"
            onClick={() => setShowMoreInfo((prev) => !prev)}
            aria-expanded={showMoreInfo}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
              showMoreInfo
                ? "bg-blue-50 border-blue-200 text-blue-700"
                : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Mais informações</span>
            {!showMoreInfo && activeAdvancedCount > 0 && (
              <span
                aria-label={`${activeAdvancedCount} filtros ativos`}
                className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-blue-600 text-white text-[10px] font-semibold"
              >
                {activeAdvancedCount}
              </span>
            )}
            {showMoreInfo ? (
              <ChevronUp className="w-3.5 h-3.5 text-blue-600" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            )}
          </button>

          <button
            type="button"
            onClick={onSync}
            disabled={syncing}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-60 cursor-pointer"
          >
            {syncing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            Atualizar
          </button>
        </div>
      </div>

      {/* Gaveta recolhível de filtros e controles avançados */}
      {showMoreInfo && (
        <div className="border-b border-slate-100 bg-slate-50/40">
          <div className="px-3.5 sm:px-5 py-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium text-slate-500">Nome</span>
              <input
                type="text"
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Filtrar por nome"
                autoComplete="off"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-500"
              />
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium text-slate-500">Status</span>
              <div
                role="group"
                aria-label="Filtrar por status"
                className="grid grid-cols-3 rounded-lg border border-slate-200 bg-white p-0.5 h-[38px]"
              >
                {STATUS_OPTIONS.map((opt) => {
                  const active = statusFilter === opt.value;
                  const activeStyle =
                    opt.value === "ACTIVE"
                      ? "bg-emerald-600 text-white shadow-sm"
                      : opt.value === "INACTIVE"
                        ? "bg-slate-700 text-white shadow-sm"
                        : "bg-blue-600 text-white shadow-sm";
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onStatusChange(opt.value)}
                      className={`rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        active ? activeStyle : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <SearchableSelect
              label="Conta de Anúncio"
              value={adAccountId}
              options={accountOptions}
              onChange={onAdAccountChange}
            />

            <SearchableSelect
              label="Produto"
              value={productId}
              options={productOptions}
              onChange={onProductChange}
            />
          </div>

          <div className="px-3.5 sm:px-5 py-2.5 border-t border-slate-100/80 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              {showCategoryControls && (
                <>
                  <div
                    role="group"
                    aria-label="Filtrar por objetivo"
                    className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5"
                  >
                    {CATEGORY_OPTIONS.map((opt) => {
                      const active = categoryFilter === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => onCategoryChange(opt.value)}
                          className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                            active
                              ? "bg-blue-600 text-white shadow-sm"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={onToggleIncludeHidden}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      includeHidden
                        ? "bg-amber-50 border-amber-200 text-amber-700"
                        : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {includeHidden ? (
                      <Eye className="w-3.5 h-3.5" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5" />
                    )}
                    <span>{includeHidden ? "Mostrando ocultas" : "Mostrar ocultas"}</span>
                  </button>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs text-slate-500">
                Última sincronização: {formatDateTimeBR(lastSyncAt)}
              </span>
              <div className="w-36">
                <SearchableSelect
                  value={syncDays}
                  options={SYNC_DAYS_OPTIONS}
                  onChange={onSyncDaysChange}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
