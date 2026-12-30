import React from "react";
import { ShoppingBag, Sparkles, TrendingUp } from "lucide-react";

import { formatBRL } from "../lib/api";
import { DashboardSummary } from "../types/api";

interface ResumoOrderBumpsTabProps {
  summary: DashboardSummary | null;
}

export const ResumoOrderBumpsTab: React.FC<ResumoOrderBumpsTabProps> = ({ summary }) => {
  const kpis = summary?.kpis;
  const obList = summary?.order_bumps_by_product ?? [];
  const mainCount = kpis?.main_sales_count ?? 0;
  const mainRev = kpis?.main_revenue_cents ?? 0;
  const obCount = kpis?.order_bump_count ?? 0;
  const obRev = kpis?.order_bump_revenue_cents ?? 0;
  const obRate = kpis?.order_bump_rate_percent ?? 0;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between text-sm font-medium text-slate-600">
            <span>Vendas Principais</span>
            <ShoppingBag className="w-4 h-4 text-blue-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{mainCount}</div>
          <div className="mt-1 text-xs text-slate-500">Faturamento: {formatBRL(mainRev)}</div>
        </div>

        <div className="bg-white rounded-xl border border-indigo-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between text-sm font-medium text-indigo-700">
            <span>Order Bumps Vendidos</span>
            <Sparkles className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-indigo-700">{obCount}</div>
          <div className="mt-1 text-xs text-slate-500">Adicionais no checkout</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between text-sm font-medium text-slate-600">
            <span>Faturamento Order Bumps</span>
            <TrendingUp className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-600">{formatBRL(obRev)}</div>
          <div className="mt-1 text-xs text-slate-500">
            Ticket médio OB: {obCount > 0 ? formatBRL(Math.round(obRev / obCount)) : "N/A"}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between text-sm font-medium text-slate-600">
            <span>Taxa de Order Bump</span>
            <Sparkles className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {obRate.toFixed(1).replace(".", ",")}%
          </div>
          <div className="mt-1 text-xs text-slate-500">Bumps por venda principal</div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="mb-4">
          <h2 className="text-sm font-semibold text-slate-800">Desempenho por Order Bump</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Soma exata do valor vendido de cada produto de Order Bump no período selecionado.
          </p>
        </div>

        {obList.length === 0 ? (
          <p className="text-sm text-slate-400 py-6 text-center">
            Nenhum Order Bump aprovado no período selecionado.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Produto (Order Bump)</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Qtd. Vendida</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Valor Bruto</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Faturamento Líquido</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Ticket Médio Líq.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {obList.map((item, idx) => {
                  const avgCents =
                    item.orders_count > 0
                      ? Math.round(item.net_revenue_cents / item.orders_count)
                      : 0;
                  return (
                    <tr key={`${item.product_id ?? "ob"}-${idx}`} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3 font-medium text-slate-800">
                        <span className="inline-flex items-center gap-2">
                          <span>{item.product_name}</span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                            Order Bump
                          </span>
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-indigo-700">
                        {item.orders_count}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-600">
                        {formatBRL(item.gross_revenue_cents)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-600">
                        {formatBRL(item.net_revenue_cents)}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-700">
                        {formatBRL(avgCents)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
