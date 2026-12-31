import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, ShieldAlert, Sparkles, X, Zap } from "lucide-react";

import { apiRequest } from "../lib/api";
import { SearchableSelect } from "./SearchableSelect";
import { useToast } from "./ToastProvider";

export interface AutomationRuleItem {
  id: number;
  name: string;
  is_active: boolean;
  scope: "campaign" | "adset" | "ad";
  date_window: "today" | "last_3d" | "last_7d";
  condition_type: "spend_no_sales" | "cpa_above" | "roas_above";
  threshold_spend_cents: number;
  threshold_cpa_cents: number;
  threshold_roas: number;
  min_sales_count: number;
  action_type: "notify_only" | "pause_and_notify";
  webhook_url: string | null;
  cooldown_minutes: number;
  last_triggered_at: string | null;
  created_at: string | null;
}

interface AutomationRuleModalProps {
  isOpen: boolean;
  editingRule: AutomationRuleItem | null;
  onClose: () => void;
  onSaved: () => void;
}

const SCOPE_OPTIONS = [
  { value: "adset", label: "Conjuntos de Anúncio" },
  { value: "ad", label: "Anúncios" },
  { value: "campaign", label: "Campanhas" },
];

const WINDOW_OPTIONS = [
  { value: "today", label: "Hoje" },
  { value: "last_3d", label: "Últimos 3 dias" },
  { value: "last_7d", label: "Últimos 7 dias" },
];

const CONDITION_OPTIONS = [
  { value: "spend_no_sales", label: "Stop-Loss: Gasto sem vendas" },
  { value: "cpa_above", label: "Stop-Loss: CPA acima do limite" },
  { value: "roas_above", label: "Escala: ROAS acima da meta" },
];

const ACTION_OPTIONS = [
  { value: "notify_only", label: "Apenas avisar (Webhook / WhatsApp)" },
  { value: "pause_and_notify", label: "Pausar na Meta Ads + Avisar" },
];

function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

function inputToCents(raw: string): number {
  const normalized = raw.replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, "");
  const num = Number(normalized);
  return Number.isFinite(num) && num > 0 ? Math.round(num * 100) : 0;
}

export const AutomationRuleModal: React.FC<AutomationRuleModalProps> = ({
  isOpen,
  editingRule,
  onClose,
  onSaved,
}) => {
  const { showToast } = useToast();
  const [name, setName] = useState("");
  const [scope, setScope] = useState<"campaign" | "adset" | "ad">("adset");
  const [dateWindow, setDateWindow] = useState<"today" | "last_3d" | "last_7d">("today");
  const [conditionType, setConditionType] = useState<"spend_no_sales" | "cpa_above" | "roas_above">(
    "spend_no_sales"
  );
  const [spendInput, setSpendInput] = useState("40,00");
  const [cpaInput, setCpaInput] = useState("35,00");
  const [roasInput, setRoasInput] = useState("2.5");
  const [minSales, setMinSales] = useState("2");
  const [actionType, setActionType] = useState<"notify_only" | "pause_and_notify">("notify_only");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [cooldownMinutes, setCooldownMinutes] = useState("180");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingRule) {
      setName(editingRule.name);
      setScope(editingRule.scope);
      setDateWindow(editingRule.date_window);
      setConditionType(editingRule.condition_type);
      setSpendInput(centsToInput(editingRule.threshold_spend_cents || 4000));
      setCpaInput(centsToInput(editingRule.threshold_cpa_cents || 3500));
      setRoasInput(String(editingRule.threshold_roas || 2.5));
      setMinSales(String(editingRule.min_sales_count || 2));
      setActionType(editingRule.action_type);
      setWebhookUrl(editingRule.webhook_url || "");
      setCooldownMinutes(String(editingRule.cooldown_minutes || 180));
    } else {
      setName("");
      setScope("adset");
      setDateWindow("today");
      setConditionType("spend_no_sales");
      setSpendInput("40,00");
      setCpaInput("35,00");
      setRoasInput("2.5");
      setMinSales("2");
      setActionType("notify_only");
      setWebhookUrl("");
      setCooldownMinutes("180");
    }
  }, [isOpen, editingRule]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, saving, onClose]);

  const applyPreset = (preset: "stoploss" | "cpa" | "scale") => {
    if (preset === "stoploss") {
      setName("Stop-Loss: R$ 40 sem vendas (Hoje)");
      setScope("adset");
      setDateWindow("today");
      setConditionType("spend_no_sales");
      setSpendInput("40,00");
      setActionType("notify_only");
    } else if (preset === "cpa") {
      setName("CPA acima de R$ 35 (Últimos 3 dias)");
      setScope("adset");
      setDateWindow("last_3d");
      setConditionType("cpa_above");
      setCpaInput("35,00");
      setMinSales("2");
      setActionType("notify_only");
    } else {
      setName("Alerta de Escala: ROAS >= 2.5x");
      setScope("adset");
      setDateWindow("last_3d");
      setConditionType("roas_above");
      setRoasInput("2.5");
      setMinSales("3");
      setActionType("notify_only");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast("Informe um nome para a regra automática.", "error");
      return;
    }
    setSaving(true);
    try {
      const body = {
        name: name.trim(),
        is_active: editingRule ? editingRule.is_active : true,
        scope,
        date_window: dateWindow,
        condition_type: conditionType,
        threshold_spend_cents: conditionType === "spend_no_sales" ? inputToCents(spendInput) : 0,
        threshold_cpa_cents: conditionType === "cpa_above" ? inputToCents(cpaInput) : 0,
        threshold_roas:
          conditionType === "roas_above" ? Number(roasInput.replace(",", ".")) || 0 : 0,
        min_sales_count: conditionType === "spend_no_sales" ? 0 : Math.max(1, Number(minSales) || 1),
        action_type: actionType,
        webhook_url: webhookUrl.trim() || null,
        cooldown_minutes: Math.max(5, Number(cooldownMinutes) || 180),
      };

      if (editingRule) {
        await apiRequest(`/api/automations/rules/${editingRule.id}`, {
          method: "PUT",
          body: JSON.stringify(body),
        });
        showToast("Regra automática atualizada!", "success");
      } else {
        await apiRequest("/api/automations/rules", {
          method: "POST",
          body: JSON.stringify(body),
        });
        showToast("Regra automática criada!", "success");
      }
      onSaved();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao salvar regra.", "error");
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={editingRule ? "Editar Regra Automática" : "Nova Regra Automática"}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-[1px] p-4"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[90dvh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-blue-600" />
            <h3 className="text-base font-semibold text-slate-900">
              {editingRule ? "Editar Regra Automática" : "Nova Regra Automática"}
            </h3>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Fechar"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} autoComplete="off" className="p-5 space-y-4 overflow-y-auto">
          {!editingRule && (
            <div>
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-1.5">
                Modelos rápidos
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => applyPreset("stoploss")}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 bg-red-50/70 text-red-700 text-xs font-medium hover:bg-red-100 cursor-pointer"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Stop-Loss sem vendas
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset("cpa")}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-200 bg-amber-50/70 text-amber-800 text-xs font-medium hover:bg-amber-100 cursor-pointer"
                >
                  CPA alto
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset("scale")}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50/70 text-emerald-700 text-xs font-medium hover:bg-emerald-100 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Escala por ROAS
                </button>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Nome da Regra</label>
            <input
              type="text"
              name="automation_rule_name"
              autoComplete="off"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Stop-Loss R$ 40 sem vendas"
              maxLength={120}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <SearchableSelect
              label="Aplicar em (somente ativos de Vendas)"
              value={scope}
              options={SCOPE_OPTIONS}
              onChange={(v) => setScope(v as "campaign" | "adset" | "ad")}
            />
            <SearchableSelect
              label="Janela de avaliação"
              value={dateWindow}
              options={WINDOW_OPTIONS}
              onChange={(v) => setDateWindow(v as "today" | "last_3d" | "last_7d")}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <SearchableSelect
              label="Condição de disparo"
              value={conditionType}
              options={CONDITION_OPTIONS}
              onChange={(v) =>
                setConditionType(v as "spend_no_sales" | "cpa_above" | "roas_above")
              }
            />

            {conditionType === "spend_no_sales" && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Gasto mínimo sem vendas (R$)
                </label>
                <input
                  type="text"
                  name="threshold_spend_brl"
                  autoComplete="off"
                  value={spendInput}
                  onChange={(e) => setSpendInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
                />
              </div>
            )}

            {conditionType === "cpa_above" && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  CPA limite (R$)
                </label>
                <input
                  type="text"
                  name="threshold_cpa_brl"
                  autoComplete="off"
                  value={cpaInput}
                  onChange={(e) => setCpaInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
                />
              </div>
            )}

            {conditionType === "roas_above" && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  ROAS mínimo (ex.: 2.5)
                </label>
                <input
                  type="text"
                  name="threshold_roas_val"
                  autoComplete="off"
                  value={roasInput}
                  onChange={(e) => setRoasInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
                />
              </div>
            )}
          </div>

          {conditionType !== "spend_no_sales" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Mínimo de vendas principais
                </label>
                <input
                  type="number"
                  min={1}
                  name="min_sales_threshold"
                  autoComplete="off"
                  value={minSales}
                  onChange={(e) => setMinSales(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <SearchableSelect
              label="Ação ao disparar"
              value={actionType}
              options={ACTION_OPTIONS}
              onChange={(v) => setActionType(v as "notify_only" | "pause_and_notify")}
            />
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Cooldown por item (minutos)
              </label>
              <input
                type="number"
                min={5}
                max={10080}
                name="cooldown_minutes_val"
                autoComplete="off"
                value={cooldownMinutes}
                onChange={(e) => setCooldownMinutes(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {actionType === "pause_and_notify" && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-800">
              <strong>Atenção:</strong> esta regra vai <strong>pausar automaticamente</strong> na
              Meta Ads qualquer item ativo que atingir a condição. Use o botão{" "}
              <strong>Simular</strong> antes para conferir o que seria pausado.
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              URL de Webhook para alerta (n8n / ZapJords / WhatsApp) — opcional
            </label>
            <input
              type="url"
              name="automation_webhook_endpoint"
              autoComplete="off"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://seu-webhook.com/alerta-lucroads"
              maxLength={500}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-sm font-medium cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-60 cursor-pointer"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {editingRule ? "Salvar alterações" : "Criar Regra"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
