import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Coins, Loader2, Save, Sparkles } from "lucide-react";

import { apiRequest } from "../lib/api";
import { SearchableSelect } from "./SearchableSelect";
import { useToast } from "./ToastProvider";

export interface AiModelInfo {
  id: string;
  provider: "openai" | "gemini" | string;
  family: string;
  label: string;
  input_usd_per_1m: number;
  output_usd_per_1m: number;
}

interface SpySettingsPayloadResponse {
  settings: {
    ai_provider: string;
    ai_model: string;
    has_ai_api_key: boolean;
    masked_ai_api_key: string | null;
    ai_models_catalog: AiModelInfo[];
  };
}

function fmtUsd(value: number): string {
  return `US$ ${value.toFixed(2).replace(".", ",")}`;
}

function estimateCostPerAnalysisUsd(model: AiModelInfo): string {
  // Estimativa média por análise de criativo: ~1.200 tokens input + 600 tokens output
  const cost = (1200 / 1_000_000) * model.input_usd_per_1m + (600 / 1_000_000) * model.output_usd_per_1m;
  return `~US$ ${cost.toFixed(5).replace(".", ",")}`;
}

export const AiSettingsTab: React.FC = () => {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [catalog, setCatalog] = useState<AiModelInfo[]>([]);
  const [selectedModel, setSelectedModel] = useState("gpt-5-mini");
  const [maskedKey, setMaskedKey] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiRequest<SpySettingsPayloadResponse>("/api/spy/settings")
      .then((res) => {
        setCatalog(res.settings.ai_models_catalog || []);
        setSelectedModel(res.settings.ai_model || "gpt-5-mini");
        setMaskedKey(res.settings.masked_ai_api_key);
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : "Erro ao carregar configurações de IA.", "error");
      })
      .finally(() => setLoading(false));
  }, [showToast]);

  const currentModelInfo = useMemo(
    () => catalog.find((m) => m.id === selectedModel) || catalog[0] || null,
    [catalog, selectedModel]
  );

  const dropdownOptions = useMemo(
    () =>
      catalog.map((m) => ({
        value: m.id,
        label: `[${m.family}] ${m.label} — Input: ${fmtUsd(m.input_usd_per_1m)} | Output: ${fmtUsd(m.output_usd_per_1m)} / 1M`,
      })),
    [catalog]
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest<SpySettingsPayloadResponse>("/api/spy/settings", {
        method: "PUT",
        body: JSON.stringify({
          ai_model: selectedModel,
          ai_provider: "openai",
        }),
      });
      setSelectedModel(res.settings.ai_model);
      setMaskedKey(res.settings.masked_ai_api_key);
      showToast("Modelo de IA salvo com sucesso!", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao salvar configurações de IA.", "error");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-xl border border-slate-200/80 py-14 text-center text-slate-400 text-sm">
        <Loader2 className="w-5 h-5 animate-spin inline mr-2" />
        Carregando modelos de IA...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <form
        onSubmit={handleSave}
        autoComplete="off"
        className="bg-white rounded-xl border border-slate-200/80 p-5 sm:p-6 shadow-sm space-y-5"
      >
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Inteligência Artificial &amp; Seleção de Modelo
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Escolha o modelo OpenAI (Famílias 5 e 6) usado na interpretação de criativos do Espião e acompanhe o custo por 1 milhão de tokens. A chave é lida via variável <code className="font-mono text-slate-700">OPENAI_API_KEY</code> no <code className="font-mono text-slate-700">.env</code>.
              </p>
            </div>
          </div>

          {maskedKey ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              OPENAI_API_KEY ativa no .env ({maskedKey})
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-medium">
              <AlertTriangle className="w-3.5 h-3.5" />
              Defina OPENAI_API_KEY no .env do servidor
            </span>
          )}
        </div>

        <div className="max-w-2xl">
          <SearchableSelect
            label="Modelo OpenAI ativo (pesquise por família, nome ou preço)"
            value={selectedModel}
            options={dropdownOptions}
            onChange={setSelectedModel}
            placeholder="Selecione um modelo..."
          />
        </div>

        {/* Card de Custo do Modelo Selecionado */}
        {currentModelInfo && (
          <div className="rounded-xl border border-purple-200/80 bg-purple-50/40 p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <span className="text-[11px] font-medium text-purple-700">Modelo selecionado</span>
              <p className="text-sm font-semibold text-slate-900 mt-0.5">{currentModelInfo.label}</p>
              <span className="text-[11px] text-slate-500">{currentModelInfo.family}</span>
            </div>
            <div>
              <span className="text-[11px] font-medium text-slate-500">Custo Input (1M tokens)</span>
              <p className="text-base font-bold text-slate-900 mt-0.5">
                {fmtUsd(currentModelInfo.input_usd_per_1m)}
              </p>
            </div>
            <div>
              <span className="text-[11px] font-medium text-slate-500">Custo Output (1M tokens)</span>
              <p className="text-base font-bold text-slate-900 mt-0.5">
                {fmtUsd(currentModelInfo.output_usd_per_1m)}
              </p>
            </div>
            <div>
              <span className="text-[11px] font-medium text-slate-500">Estimativa / Análise</span>
              <p className="text-base font-bold text-emerald-700 mt-0.5">
                {estimateCostPerAnalysisUsd(currentModelInfo)}
              </p>
              <span className="text-[10px] text-slate-500">~1.2k in + 600 out</span>
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-60 cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Salvar Configurações de IA
          </button>
        </div>
      </form>

      {/* Tabela Comparativa de Preços (Input & Output por 1M tokens) */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2">
          <Coins className="w-4 h-4 text-amber-600" />
          <h3 className="text-sm font-semibold text-slate-800">
            Tabela Comparativa de Custos por 1 Milhão de Tokens (clique para selecionar)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-100">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Família</th>
                <th className="px-4 py-2.5 font-semibold">Modelo</th>
                <th className="px-4 py-2.5 font-semibold text-right">Input (1M)</th>
                <th className="px-4 py-2.5 font-semibold text-right">Output (1M)</th>
                <th className="px-4 py-2.5 font-semibold text-right">Est. / Análise</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {catalog.map((m) => {
                const isSelected = m.id === selectedModel;
                return (
                  <tr
                    key={m.id}
                    onClick={() => setSelectedModel(m.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? "bg-purple-50/70 font-semibold" : "hover:bg-slate-50"
                    }`}
                  >
                    <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">{m.family}</td>
                    <td className="px-4 py-2.5 text-slate-900">
                      <span>{m.label}</span>
                      <span className="ml-2 text-[10px] font-mono text-slate-400">{m.id}</span>
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-800 whitespace-nowrap">
                      {fmtUsd(m.input_usd_per_1m)}
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-800 whitespace-nowrap">
                      {fmtUsd(m.output_usd_per_1m)}
                    </td>
                    <td className="px-4 py-2.5 text-right text-emerald-700 whitespace-nowrap">
                      {estimateCostPerAnalysisUsd(m)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
