import React, { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, Sparkles, Sprout, Tag } from "lucide-react";

import { apiRequest, formatBRL, formatDateTimeBR } from "../lib/api";
import { OrganicOrdersResponse } from "../types/api";
import { useToast } from "./ToastProvider";

interface OrganicSalesPanelProps {
  preset: string;
  startDate?: string;
  endDate?: string;
  productId?: string;
  search?: string;
  shareOfTotalPercent?: number;
  refreshKey?: number;
}

export const OrganicSalesPanel: React.FC<OrganicSalesPanelProps> = ({
  preset,
  startDate = "",
  endDate = "",
  productId = "",
  search = "",
  shareOfTotalPercent,
  refreshKey = 0,
}) => {
  const { showToast } = useToast();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<OrganicOrdersResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setPage(1);
  }, [preset, startDate, endDate, productId, search]);

  const loadOrganic = useCallback(
    (silent = false) => {
      if (preset === "custom" && (!startDate || !endDate)) {
        return Promise.resolve();
      }
      if (!silent) setLoading(true);
      const params = new URLSearchParams({
        preset,
        page: String(page),
        limit: "20",
      });
      if (preset === "custom" && startDate && endDate) {
        params.set("start_date", startDate);
        params.set("end_date", endDate);
      }
      if (productId) params.set("product_id", productId);
      if (search.trim()) params.set("search", search.trim());

      return apiRequest<OrganicOrdersResponse>(
        `/api/dashboard/organic-orders?${params.toString()}`
      )
        .then(setData)
        .catch((err) => {
          if (!silent) {
            showToast(
              err instanceof Error ? err.message : "Erro ao carregar vendas orgânicas.",
              "error"
            );
          }
        })
        .finally(() => {
          if (!silent) setLoading(false);
        });
    },
    [preset, startDate, endDate, productId, search, page, showToast]
  );

  useEffect(() => {
    loadOrganic();
  }, [loadOrganic, refreshKey]);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-16 text-slate-400 gap-2">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span className="text-sm">Carregando vendas orgânicas...</span>
      </div>
    );
  }

  const summary = data?.summary;
  const mainCount = summary?.main_sales_count ?? 0;
  const obCount = summary?.order_bump_count ?? 0;
  const netRev = summary?.net_revenue_cents ?? 0;
  const avgTicket = mainCount > 0 ? Math.round(netRev / mainCount) : 0;

  return (
    <div className="space-y-4 p-4 sm:p-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-xl border border-slate-200/80 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Vendas Principais (Orgânico)</span>
            <Sprout className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{mainCount}</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Order Bumps (Orgânico)</span>
            <Sparkles className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-indigo-700">{obCount}</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-4">
          <div className="text-xs font-medium text-slate-500">Faturamento Orgânico</div>
          <div className="mt-2 text-2xl font-bold text-emerald-600">{formatBRL(netRev)}</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-4">
          <div className="text-xs font-medium text-slate-500">
            {shareOfTotalPercent != null ? "% do Faturamento Total" : "Ticket Médio Orgânico"}
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {shareOfTotalPercent != null
              ? `${shareOfTotalPercent.toFixed(1)}%`
              : mainCount > 0
                ? formatBRL(avgTicket)
                : "N/A"}
          </div>
        </div>
      </div>

      {!data || data.total === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200/80 p-8 text-center">
          <Sprout className="w-8 h-8 text-emerald-500 mx-auto mb-2 opacity-80" />
          <p className="text-sm font-medium text-slate-700">
            Nenhuma venda orgânica (sem anúncio vinculado) neste período.
          </p>
          <p className="text-xs text-slate-400 mt-1">
            Vendas da Hotmart sem campanha da Meta atribuída aparecem automaticamente aqui com a
            tag de origem (SCK / UTM / Direto).
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          {/* Quebra por origem (SCK / UTM / Direto) */}
          <div className="bg-white rounded-xl border border-slate-200/80 p-4">
            <div className="flex items-center gap-2 mb-3">
              <Tag className="w-4 h-4 text-emerald-600" />
              <h3 className="text-sm font-semibold text-slate-700">Por Origem / Tag</h3>
            </div>
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {data.by_source.map((src) => (
                <div
                  key={src.source_label}
                  className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 last:border-0"
                >
                  <div className="min-w-0">
                    <p
                      title={src.source_label}
                      className="text-sm font-medium text-slate-800 truncate"
                    >
                      {src.source_label}
                    </p>
                    <p className="text-xs text-slate-400">
                      {src.main_sales_count}{" "}
                      {src.main_sales_count === 1 ? "venda" : "vendas"}
                      {src.order_bump_count > 0 ? ` · ${src.order_bump_count} OB` : ""}
                    </p>
                  </div>
                  <span className="text-sm font-semibold text-emerald-700 shrink-0">
                    {formatBRL(src.net_revenue_cents)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Lista paginada das vendas orgânicas */}
          <div className="xl:col-span-2 bg-white rounded-xl border border-slate-200/80 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-700">
                Vendas Orgânicas ({data.total})
              </h3>
              <span className="text-xs text-slate-400">
                Página {data.page} de {data.total_pages}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-2.5">Data</th>
                    <th className="px-4 py-2.5">Produto</th>
                    <th className="px-4 py-2.5">Origem / Tag</th>
                    <th className="px-4 py-2.5">Comprador</th>
                    <th className="px-4 py-2.5 text-right">Faturamento</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {data.items.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-2.5 text-xs text-slate-500 whitespace-nowrap">
                        {formatDateTimeBR(item.ordered_at)}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-slate-800 truncate max-w-[200px]">
                            {item.product_name}
                          </span>
                          {item.is_order_bump && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
                              OB
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/70 max-w-[160px] truncate">
                          {item.source_label}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600 truncate max-w-[150px]">
                        {item.buyer_name || "—"}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-slate-900 whitespace-nowrap">
                        {formatBRL(item.net_amount_cents)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {data.total_pages > 1 && (
              <div className="px-4 py-2.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <span>
                  Mostrando {data.items.length} de {data.total} registros
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Anterior
                  </button>
                  <button
                    type="button"
                    disabled={page >= data.total_pages}
                    onClick={() => setPage((p) => Math.min(data.total_pages, p + 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    Próxima
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
