import React from "react";
import { CheckCircle2, Eye, EyeOff, Loader2, RefreshCw, ShoppingBag } from "lucide-react";

import { formatDateTimeBR } from "../lib/api";
import { MetaColumnKey, MetaColumnsMenu } from "./MetaColumnsMenu";
import { SearchableSelect } from "./SearchableSelect";

const PERIOD_OPTIONS = [
  { value: "today", label: "Hoje" },
  { value: "yesterday", label: "Ontem" },
  { value: "last_7d", label: "Últimos 7 dias" },
  { value: "last_30d", label: "Últimos 30 dias" },
  { value: "this_month", label: "Mês atual" },
  { value: "last_month", label: "Mês passado" },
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
  onAdAccountChange: (v: string) => void;
  onProductChange: (v: string) => void;
  visibleColumns: Record<MetaColumnKey, boolean>;
  columnOrder: MetaColumnKey[];
  onToggleColumn: (key: MetaColumnKey) => void;
  onReorderColumns: (sourceKey: MetaColumnKey, targetKey: MetaColumnKey) => void;
  onResetColumns: () => void;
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
  onAdAccountChange,
  onProductChange,
  visibleColumns,
  columnOrder,
  onToggleColumn,
  onReorderColumns,
  onResetColumns,
}) => {
  return (
    <>
      <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500 text-white text-xs font-medium">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Rastreamento ativo
          </span>

          {showCategoryControls && (
            <>
              <div
                role="group"
                aria-label="Filtrar por objetivo"
                className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5"
              >
                {CATEGORY_OPTIONS.map((opt) => {
                  const active = categoryFilter === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onCategoryChange(opt.value)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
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
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                  includeHidden
                    ? "bg-amber-50 border-amber-200 text-amber-700"
                    : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                {includeHidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                <span>{includeHidden ? "Mostrando ocultas" : "Mostrar ocultas"}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onToggleOnlyWithSales}
            aria-pressed={onlyWithSales}
            title="Ocultar do painel tudo que não teve vendas no período"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
              onlyWithSales
                ? "bg-emerald-50 border-emerald-300 text-emerald-700"
                : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>{onlyWithSales ? "Só com vendas (ativo)" : "Só com vendas"}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs text-slate-500">
            Última sincronização: {formatDateTimeBR(lastSyncAt)}
          </span>
          <MetaColumnsMenu
            visibleColumns={visibleColumns}
            columnOrder={columnOrder}
            onToggleColumn={onToggleColumn}
            onReorderColumns={onReorderColumns}
            onResetDefaults={onResetColumns}
          />
          <div className="w-36">
            <SearchableSelect
              value={syncDays}
              options={SYNC_DAYS_OPTIONS}
              onChange={onSyncDaysChange}
            />
          </div>
          <button
            type="button"
            onClick={onSync}
            disabled={syncing}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-60"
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

      <div className="px-5 py-4 border-b border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-slate-500">Nome</span>
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filtrar por nome"
            autoComplete="off"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-500"
          />
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-slate-500">Status</span>
          <div
            role="group"
            aria-label="Filtrar por status"
            className="grid grid-cols-3 rounded-lg border border-slate-200 bg-slate-50 p-0.5 h-[38px]"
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
                  className={`rounded-md text-xs font-medium transition-colors ${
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
          label="Período de Visualização"
          value={preset}
          options={PERIOD_OPTIONS}
          onChange={onPresetChange}
        />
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
    </>
  );
};
