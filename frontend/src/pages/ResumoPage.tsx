import React, { useCallback, useEffect, useState } from "react";
import { Info, LayoutDashboard, Loader2, Sparkles, Sprout, TrendingUp } from "lucide-react";

import { apiRequest, formatBRL } from "../lib/api";
import { DashboardFiltersData, DashboardSummary, TrafficOriginFilter } from "../types/api";
import { DailyEvolutionChart } from "../components/DailyEvolutionChart";
import { CustomDateRangeInputs, getDefaultCustomRange } from "../components/CustomDateRangeInputs";
import { OrganicSalesPanel } from "../components/OrganicSalesPanel";
import { ResumoOrderBumpsTab } from "../components/ResumoOrderBumpsTab";
import { SearchableSelect } from "../components/SearchableSelect";
import { useToast } from "../components/ToastProvider";
import { DEFAULT_AUTO_REFRESH_MS, useAutoRefresh } from "../hooks/useAutoRefresh";

type ResumoTab = "overview" | "order_bumps" | "organic" | "evolution";

const RESUMO_TAB_KEY = "utmfy_resumo_tab";

const ORIGIN_OPTIONS: { value: TrafficOriginFilter; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "paid", label: "Tráfego Pago" },
  { value: "organic", label: "Orgânico" },
];

function getSavedResumoTab(): ResumoTab {
  const v = localStorage.getItem(RESUMO_TAB_KEY) as ResumoTab | null;
  return v && (v === "overview" || v === "order_bumps" || v === "organic" || v === "evolution")
    ? v
    : "overview";
}

const PERIOD_OPTIONS = [
  { value: "today", label: "Hoje" },
  { value: "yesterday", label: "Ontem" },
  { value: "last_7d", label: "Últimos 7 dias" },
  { value: "last_30d", label: "Últimos 30 dias" },
  { value: "this_month", label: "Mês atual" },
  { value: "last_month", label: "Mês passado" },
  { value: "all_time", label: "Todo o período" },
  { value: "custom", label: "Personalizado" },
];

interface KpiCardProps {
  title: string;
  value: string;
  tooltip?: string;
  highlight?: "positive" | "negative" | "neutral";
}

const KpiCard: React.FC<KpiCardProps> = ({ title, value, tooltip, highlight = "neutral" }) => {
  const valueColor =
    highlight === "positive"
      ? "text-emerald-600"
      : highlight === "negative"
        ? "text-red-600"
        : "text-slate-900";

  return (
    <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-slate-600">{title}</span>
        {tooltip && (
          <span title={tooltip} className="text-slate-400 hover:text-slate-600">
            <Info className="w-4 h-4" />
          </span>
        )}
      </div>
      <div className={`mt-2.5 text-2xl font-bold tracking-tight ${valueColor}`}>{value}</div>
    </div>
  );
};

export const ResumoPage: React.FC = () => {
  const { showToast } = useToast();
  const [activeTab, setActiveTabState] = useState<ResumoTab>(getSavedResumoTab);
  const [preset, setPreset] = useState("today");
  const defaultRange = getDefaultCustomRange();
  const [startDate, setStartDate] = useState(defaultRange.startDate);
  const [endDate, setEndDate] = useState(defaultRange.endDate);

  const setActiveTab = (tab: ResumoTab) => {
    setActiveTabState(tab);
    if (!window.location.search.includes("__ui_audit=1")) {
      localStorage.setItem(RESUMO_TAB_KEY, tab);
    }
  };
  const [adAccountId, setAdAccountId] = useState("");
  const [trafficSource, setTrafficSource] = useState("");
  const [platform, setPlatform] = useState("");
  const [productId, setProductId] = useState("");
  const [includeNonSales, setIncludeNonSales] = useState(false);
  const [originType, setOriginType] = useState<TrafficOriginFilter>("all");

  const [filtersData, setFiltersData] = useState<DashboardFiltersData | null>(null);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const loadFilters = useCallback(() => {
    apiRequest<DashboardFiltersData>("/api/dashboard/filters")
      .then(setFiltersData)
      .catch(() => {});
  }, []);

  const loadSummary = useCallback(
    (silent = false) => {
      if (preset === "custom" && (!startDate || !endDate)) return Promise.resolve();
      if (!silent) setLoading(true);
      const params = new URLSearchParams({
        preset,
        include_non_sales: String(includeNonSales),
        origin_type: originType,
      });
      if (preset === "custom" && startDate && endDate) {
        params.set("start_date", startDate);
        params.set("end_date", endDate);
      }
      if (adAccountId) params.set("ad_account_id", adAccountId);
      if (trafficSource) params.set("traffic_source", trafficSource);
      if (platform) params.set("platform", platform);
      if (productId) params.set("product_id", productId);

      return apiRequest<DashboardSummary>(`/api/dashboard/summary?${params.toString()}`)
        .then(setSummary)
        .catch((err) => {
          if (!silent) {
            showToast(err instanceof Error ? err.message : "Erro ao carregar resumo.", "error");
          }
        })
        .finally(() => {
          if (!silent) setLoading(false);
        });
    },
    [preset, startDate, endDate, adAccountId, trafficSource, platform, productId, includeNonSales, originType, showToast]
  );

  useEffect(() => {
    loadFilters();
  }, [loadFilters]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useAutoRefresh(() => {
    loadFilters();
    return loadSummary(true);
  }, DEFAULT_AUTO_REFRESH_MS);

  const kpis = summary?.kpis;
  const accountOptions = [
    { value: "", label: "Qualquer" },
    ...(filtersData?.ad_accounts.map((a) => ({ value: String(a.id), label: a.name })) || []),
  ];
  const sourceOptions = [
    { value: "", label: "Qualquer" },
    ...(filtersData?.traffic_sources.map((s) => ({ value: s, label: s })) || []),
  ];
  const platformOptions = [
    { value: "", label: "Qualquer" },
    { value: "hotmart", label: "Hotmart" },
  ];
  const productOptions = [
    { value: "", label: "Qualquer" },
    ...(filtersData?.products.map((p) => ({ value: String(p.id), label: p.name })) || []),
  ];

  return (
    <div className="space-y-5">
      {/* Barra de Filtros (fiel à imagem 1) */}
      <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <SearchableSelect
            label="Período de Visualização"
            value={preset}
            options={PERIOD_OPTIONS}
            onChange={setPreset}
          />
          <SearchableSelect
            label="Conta de Anúncio"
            value={adAccountId}
            options={accountOptions}
            onChange={setAdAccountId}
          />
          <SearchableSelect
            label="Fonte de Tráfego"
            value={trafficSource}
            options={sourceOptions}
            onChange={setTrafficSource}
          />
          <SearchableSelect
            label="Plataforma"
            value={platform}
            options={platformOptions}
            onChange={setPlatform}
          />
          <SearchableSelect
            label="Produto"
            value={productId}
            options={productOptions}
            onChange={setProductId}
          />
        </div>

        {preset === "custom" && (
          <div className="mt-3">
            <CustomDateRangeInputs
              startDate={startDate}
              endDate={endDate}
              onStartDateChange={setStartDate}
              onEndDateChange={setEndDate}
            />
          </div>
        )}

        <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Filtrar por origem das vendas"
              className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5"
            >
              {ORIGIN_OPTIONS.map((opt) => {
                const active = originType === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setOriginType(opt.value)}
                    className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? opt.value === "organic"
                          ? "bg-emerald-600 text-white shadow-sm"
                          : "bg-blue-600 text-white shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
              <button
                type="button"
                role="switch"
                aria-checked={includeNonSales}
                onClick={() => setIncludeNonSales((prev) => !prev)}
                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                  includeNonSales ? "bg-blue-600" : "bg-slate-300"
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                    includeNonSales ? "translate-x-4" : "translate-x-1"
                  }`}
                />
              </button>
              <span className="text-xs font-medium text-slate-700">
                Incluir campanhas de conteúdo, leads e ocultas no cálculo
              </span>
            </label>
          </div>

          {!includeNonSales && (summary?.excluded_spend_cents ?? 0) > 0 && (
            <span className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1">
              <strong>{formatBRL(summary?.excluded_spend_cents ?? 0)}</strong> em campanhas de
              conteúdo/leads/ocultas fora desta visão de vendas.
            </span>
          )}
        </div>
      </div>

      {loading && !summary ? (
        <div className="flex items-center justify-center py-20 text-slate-400 gap-2">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span className="text-sm">Carregando indicadores...</span>
        </div>
      ) : (
        <>
          {/* Linha 1: 4 KPIs Principais */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <KpiCard
              title="Faturamento Líquido"
              value={formatBRL(kpis?.net_revenue_cents ?? 0)}
              tooltip="Soma das vendas aprovadas líquidas no período selecionado."
            />
            <KpiCard
              title="Gastos com anúncios"
              value={formatBRL(kpis?.ad_spend_cents ?? 0)}
              tooltip="Total investido na Meta Ads no período selecionado."
            />
            <KpiCard
              title="ROAS"
              value={kpis?.roas != null ? `${kpis.roas.toFixed(2)}x` : "N/A"}
              tooltip="Retorno sobre o gasto com anúncios (Faturamento Líquido / Gastos)."
            />
            <KpiCard
              title="Lucro"
              value={formatBRL(kpis?.profit_cents ?? 0)}
              tooltip="Faturamento Líquido menos gastos com anúncios, custos, impostos, taxas e despesas."
              highlight={
                (kpis?.profit_cents ?? 0) > 0
                  ? "positive"
                  : (kpis?.profit_cents ?? 0) < 0
                    ? "negative"
                    : "neutral"
              }
            />
          </div>

          {/* Abas para separar Indicadores vs. Gráfico de Evolução Diária */}
          <div className="bg-white rounded-xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
            <div className="flex overflow-x-auto border-b border-slate-200">
              <button
                type="button"
                onClick={() => setActiveTab("overview")}
                className={`flex items-center gap-2 px-4 sm:px-5 py-3 text-xs sm:text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === "overview"
                    ? "border-blue-600 text-blue-600 bg-blue-50/30"
                    : "border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                }`}
              >
                <LayoutDashboard className="w-4 h-4 shrink-0" />
                <span>Indicadores &amp; Produtos</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("order_bumps")}
                className={`flex items-center gap-2 px-4 sm:px-5 py-3 text-xs sm:text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === "order_bumps"
                    ? "border-blue-600 text-blue-600 bg-blue-50/30"
                    : "border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                }`}
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>Order Bumps</span>
                {(kpis?.order_bump_count ?? 0) > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-100 text-indigo-700">
                    {kpis?.order_bump_count}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("organic")}
                className={`flex items-center gap-2 px-4 sm:px-5 py-3 text-xs sm:text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === "organic"
                    ? "border-emerald-600 text-emerald-700 bg-emerald-50/40"
                    : "border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                }`}
              >
                <Sprout className="w-4 h-4 shrink-0" />
                <span>Orgânico</span>
                {(summary?.organic_summary?.main_sales_count ?? 0) > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700">
                    {summary?.organic_summary?.main_sales_count}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("evolution")}
                className={`flex items-center gap-2 px-4 sm:px-5 py-3 text-xs sm:text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === "evolution"
                    ? "border-blue-600 text-blue-600 bg-blue-50/30"
                    : "border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                }`}
              >
                <TrendingUp className="w-4 h-4 shrink-0" />
                <span>Evolução Diária</span>
              </button>
            </div>
          </div>

          {activeTab === "evolution" ? (
            <DailyEvolutionChart series={summary?.daily_series ?? []} />
          ) : activeTab === "order_bumps" ? (
            <ResumoOrderBumpsTab summary={summary} />
          ) : activeTab === "organic" ? (
            <div className="bg-white rounded-xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
              <OrganicSalesPanel
                preset={preset}
                startDate={startDate}
                endDate={endDate}
                productId={productId}
                shareOfTotalPercent={summary?.organic_summary?.share_of_total_percent}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold text-slate-700">Vendas por Produto (Principal)</h2>
                <span title="Ranking de produtos com vendas aprovadas no período." className="text-slate-400">
                  <Info className="w-4 h-4" />
                </span>
              </div>

              {!summary || summary.sales_by_product.length === 0 ? (
                <p className="text-sm text-slate-400">Nenhuma venda por aqui</p>
              ) : (
                <div className="space-y-3 overflow-y-auto max-h-72 pr-1">
                  {summary.sales_by_product.map((item, idx) => (
                    <div
                      key={`${item.product_id ?? "p"}-${idx}`}
                      className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 last:border-0"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-800 truncate">
                          {item.product_name}
                        </p>
                        <p className="text-xs text-slate-400">
                          {item.orders_count} {item.orders_count === 1 ? "venda" : "vendas"}
                        </p>
                      </div>
                      <span className="text-sm font-semibold text-slate-900 shrink-0">
                        {formatBRL(item.net_revenue_cents)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="xl:col-span-3 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <KpiCard
                title="Vendas Pendentes"
                value={formatBRL(kpis?.pending_sales_cents ?? 0)}
                tooltip="Pedidos aguardando pagamento (Pix/Boleto)."
              />
              <KpiCard
                title="ROI"
                value={kpis?.roi != null ? `${kpis.roi.toFixed(1)}%` : "N/A"}
                tooltip="Retorno sobre investimento ((Lucro / Gastos) × 100)."
              />
              <KpiCard
                title="Custos de Produto"
                value={formatBRL(kpis?.product_costs_cents ?? 0)}
                tooltip="Custo unitário configurado por produto multiplicado pelas vendas aprovadas."
              />

              <KpiCard
                title="Vendas Reembolsadas"
                value={formatBRL(kpis?.refunded_sales_cents ?? 0)}
                tooltip="Total de pedidos reembolsados ou chargeback no período."
              />
              <KpiCard
                title="Margem"
                value={kpis?.margin_percent != null ? `${kpis.margin_percent.toFixed(1)}%` : "N/A"}
                tooltip="Margem de lucro sobre o faturamento líquido."
              />
              <KpiCard
                title="Despesas adicionais"
                value={formatBRL(kpis?.additional_expenses_cents ?? 0)}
                tooltip="Despesas extras lançadas na aba Despesas dentro do período."
              />

              <KpiCard
                title="Imposto sobre vendas"
                value={formatBRL(kpis?.sales_tax_cents ?? 0)}
                tooltip="Calculado automaticamente com base na alíquota configurada em Taxas."
              />
              <KpiCard
                title="Reembolso"
                value={`${(kpis?.refund_rate_percent ?? 0).toFixed(1)}%`}
                tooltip="Percentual de pedidos reembolsados sobre o total finalizado."
              />
              <KpiCard
                title="Taxas"
                value={formatBRL(kpis?.platform_fees_cents ?? 0)}
                tooltip="Taxas cobradas pela plataforma de pagamento (Hotmart)."
              />
            </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
