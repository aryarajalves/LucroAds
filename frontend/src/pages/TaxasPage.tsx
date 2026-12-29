import React, { useEffect, useState } from "react";
import { Loader2, Save } from "lucide-react";

import { apiRequest, formatBRL } from "../lib/api";
import { FinanceSettings, PaginatedResponse, ProductItem } from "../types/api";
import { useToast } from "../components/ToastProvider";

export const TaxasPage: React.FC = () => {
  const { showToast } = useToast();
  const [salesTax, setSalesTax] = useState("0");
  const [gatewayFee, setGatewayFee] = useState("0");
  const [defaultCost, setDefaultCost] = useState("0");
  const [saving, setSaving] = useState(false);

  const [products, setProducts] = useState<ProductItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      apiRequest<FinanceSettings>("/api/finance/settings"),
      apiRequest<PaginatedResponse<ProductItem>>("/api/products?page=1&limit=50"),
    ])
      .then(([cfg, prods]) => {
        setSalesTax(String(cfg.sales_tax_percent));
        setGatewayFee(String(cfg.default_gateway_fee_percent));
        setDefaultCost(String((cfg.default_product_cost_cents / 100).toFixed(2)));
        setProducts(prods.items);
      })
      .catch((err) => showToast(err instanceof Error ? err.message : "Erro ao carregar taxas.", "error"))
      .finally(() => setLoading(false));
  }, [showToast]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest("/api/finance/settings", {
        method: "PUT",
        body: JSON.stringify({
          sales_tax_percent: parseFloat(salesTax.replace(",", ".")) || 0,
          default_gateway_fee_percent: parseFloat(gatewayFee.replace(",", ".")) || 0,
          default_product_cost_cents: Math.round((parseFloat(defaultCost.replace(",", ".")) || 0) * 100),
        }),
      });
      showToast("Taxas e impostos atualizados!", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao salvar taxas.", "error");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-400 gap-2">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span className="text-sm">Carregando configurações financeiras...</span>
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="bg-white rounded-xl border border-slate-200/80 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <h2 className="text-base font-semibold text-slate-900">Impostos e Taxas Padrão</h2>
        <p className="text-sm text-slate-500 mt-1">
          Esses percentuais alimentam o cálculo automático de <strong>Lucro</strong>,{" "}
          <strong>Margem</strong> e <strong>Imposto sobre vendas</strong> no Resumo.
        </p>

        <form onSubmit={handleSaveSettings} autoComplete="off" className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Imposto sobre vendas (%)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              max="100"
              name="sales_tax_pct"
              autoComplete="off"
              value={salesTax}
              onChange={(e) => setSalesTax(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Taxa padrão da plataforma (%)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              max="100"
              name="gateway_fee_pct"
              autoComplete="off"
              value={gatewayFee}
              onChange={(e) => setGatewayFee(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Custo padrão por venda (R$)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              name="default_prod_cost"
              autoComplete="off"
              value={defaultCost}
              onChange={(e) => setDefaultCost(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
            />
          </div>

          <div className="sm:col-span-3 flex justify-end pt-1">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Salvar configurações
            </button>
          </div>
        </form>
      </div>

      <div className="bg-white rounded-xl border border-slate-200/80 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <h3 className="text-sm font-semibold text-slate-900">Produtos Sincronizados (Hotmart)</h3>
        {products.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">
            Nenhum produto recebido ainda. Eles aparecem automaticamente ao receber vendas via Webhook da Hotmart.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-slate-100">
            {products.map((p) => (
              <div key={p.id} className="py-3 flex items-center justify-between text-sm">
                <div>
                  <div className="font-medium text-slate-800">{p.name}</div>
                  <div className="text-xs text-slate-400">ID: {p.external_id}</div>
                </div>
                <div className="font-medium text-slate-700">{formatBRL(p.cost_cents)}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
