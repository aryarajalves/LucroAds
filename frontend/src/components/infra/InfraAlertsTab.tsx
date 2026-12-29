import React, { useEffect, useState } from "react";
import { Bell, Loader2, Save, Send } from "lucide-react";

import { apiRequest } from "../../lib/api";
import { InfraAlertsConfig } from "../../types/api";
import { SearchableSelect } from "../SearchableSelect";
import { useToast } from "../ToastProvider";

interface InfraAlertsTabProps {
  initialConfig: InfraAlertsConfig;
  onUpdated: (next: InfraAlertsConfig) => void;
}

const COOLDOWN_OPTIONS = [
  { value: "5", label: "5 minutos" },
  { value: "15", label: "15 minutos (Recomendado)" },
  { value: "30", label: "30 minutos" },
  { value: "60", label: "60 minutos" },
];

export const InfraAlertsTab: React.FC<InfraAlertsTabProps> = ({ initialConfig, onUpdated }) => {
  const { showToast } = useToast();
  const [poolEnabled, setPoolEnabled] = useState(initialConfig.pool_alert_enabled);
  const [poolPercent, setPoolPercent] = useState(initialConfig.pool_alert_percent);
  const [ramEnabled, setRamEnabled] = useState(initialConfig.ram_alert_enabled);
  const [ramPercent, setRamPercent] = useState(initialConfig.ram_alert_percent);
  const [cpuEnabled, setCpuEnabled] = useState(initialConfig.cpu_alert_enabled);
  const [cpuPercent, setCpuPercent] = useState(initialConfig.cpu_alert_percent);
  const [cooldown, setCooldown] = useState(String(initialConfig.cooldown_minutes));
  const [webhookUrl, setWebhookUrl] = useState(initialConfig.webhook_url);
  const [notifyNormalized, setNotifyNormalized] = useState(initialConfig.notify_normalized);

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    setPoolEnabled(initialConfig.pool_alert_enabled);
    setPoolPercent(initialConfig.pool_alert_percent);
    setRamEnabled(initialConfig.ram_alert_enabled);
    setRamPercent(initialConfig.ram_alert_percent);
    setCpuEnabled(initialConfig.cpu_alert_enabled);
    setCpuPercent(initialConfig.cpu_alert_percent);
    setCooldown(String(initialConfig.cooldown_minutes));
    setWebhookUrl(initialConfig.webhook_url);
    setNotifyNormalized(initialConfig.notify_normalized);
  }, [initialConfig]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await apiRequest<InfraAlertsConfig>("/api/infra/alerts", {
        method: "PUT",
        body: JSON.stringify({
          pool_alert_enabled: poolEnabled,
          pool_alert_percent: poolPercent,
          ram_alert_enabled: ramEnabled,
          ram_alert_percent: ramPercent,
          cpu_alert_enabled: cpuEnabled,
          cpu_alert_percent: cpuPercent,
          cooldown_minutes: parseInt(cooldown, 10) || 15,
          webhook_url: webhookUrl.trim() || null,
          notify_normalized: notifyNormalized,
        }),
      });
      onUpdated(updated);
      showToast("Configurações de alertas salvas com sucesso!", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao salvar alertas.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleTestWebhook = async () => {
    if (!webhookUrl.trim()) {
      showToast("Informe uma URL de webhook antes de testar.", "error");
      return;
    }
    setTesting(true);
    try {
      const res = await apiRequest<{ http_status: number }>("/api/infra/alerts/test-webhook", {
        method: "POST",
        body: JSON.stringify({ webhook_url: webhookUrl.trim() }),
      });
      showToast(`Webhook testado com sucesso (HTTP ${res.http_status})!`, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Falha ao testar webhook.", "error");
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200/80 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <div className="flex items-start gap-3 mb-6">
        <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
          <Bell className="w-5 h-5" />
        </div>
        <div>
          <h3 className="text-base font-bold text-slate-900">Central de Notificações e Webhooks</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Ajuste as porcentagens de disparo para Conexões, RAM e CPU, e conecte seu Webhook
            (Discord, n8n, Slack, WhatsApp).
          </p>
        </div>
      </div>

      <form onSubmit={handleSave} autoComplete="off" className="space-y-6">
        {/* 3 cards de sliders */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={poolEnabled}
                  onChange={(e) => setPoolEnabled(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>Alerta Pool Banco</span>
              </label>
              <span className="text-sm font-bold text-blue-600">{poolPercent}%</span>
            </div>
            <input
              type="range"
              min={20}
              max={95}
              value={poolPercent}
              disabled={!poolEnabled}
              onChange={(e) => setPoolPercent(Number(e.target.value))}
              className="w-full accent-blue-600 cursor-pointer disabled:opacity-40"
            />
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>20% (Sensível)</span>
              <span>60% (Recomendado)</span>
              <span>95% (Crítico)</span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ramEnabled}
                  onChange={(e) => setRamEnabled(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>Alerta de RAM (VPS)</span>
              </label>
              <span className="text-sm font-bold text-blue-600">{ramPercent}%</span>
            </div>
            <input
              type="range"
              min={50}
              max={95}
              value={ramPercent}
              disabled={!ramEnabled}
              onChange={(e) => setRamPercent(Number(e.target.value))}
              className="w-full accent-blue-600 cursor-pointer disabled:opacity-40"
            />
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>50%</span>
              <span>80% (Recomendado)</span>
              <span>95% (Risco OOM)</span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cpuEnabled}
                  onChange={(e) => setCpuEnabled(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>Alerta de CPU</span>
              </label>
              <span className="text-sm font-bold text-blue-600">{cpuPercent}%</span>
            </div>
            <input
              type="range"
              min={50}
              max={95}
              value={cpuPercent}
              disabled={!cpuEnabled}
              onChange={(e) => setCpuPercent(Number(e.target.value))}
              className="w-full accent-blue-600 cursor-pointer disabled:opacity-40"
            />
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>50%</span>
              <span>85% (Recomendado)</span>
              <span>95% (Gargalo)</span>
            </div>
          </div>
        </div>

        {/* Intervalo Anti-Spam */}
        <div className="max-w-sm">
          <SearchableSelect
            label="Intervalo Anti-Spam (Cooldown)"
            value={cooldown}
            options={COOLDOWN_OPTIONS}
            onChange={setCooldown}
          />
          <p className="mt-1 text-[11px] text-slate-400">
            Evita flood de alertas caso a alta carga persista por muito tempo.
          </p>
        </div>

        {/* URL do Webhook + Testar */}
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1.5">
            URL do Webhook de Notificação
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="url"
              name="infra_webhook_url_field"
              autoComplete="off"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://webhook.site/sua-url-ou-n8n"
              className="flex-1 rounded-lg border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-blue-500"
            />
            <button
              type="button"
              onClick={handleTestWebhook}
              disabled={testing}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-sm font-medium text-slate-700 disabled:opacity-50 shrink-0"
            >
              {testing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Testar Webhook
            </button>
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={notifyNormalized}
            onChange={(e) => setNotifyNormalized(e.target.checked)}
            className="rounded border-slate-300 text-blue-600"
          />
          <span>
            Enviar notificação de <strong>Tráfego Normalizado</strong> quando a carga do pool voltar
            ao padrão.
          </span>
        </label>

        <div className="pt-3 border-t border-slate-100 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium shadow-sm disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Salvar Configurações
          </button>
        </div>
      </form>
    </div>
  );
};
