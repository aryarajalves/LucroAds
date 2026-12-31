import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, KeyRound, Loader2, X } from "lucide-react";

import { apiRequest } from "../lib/api";
import { AiModelInfo } from "./AiSettingsTab";
import { SearchableSelect } from "./SearchableSelect";
import { useToast } from "./ToastProvider";

interface SpySettingsResponse {
  settings: {
    preferred_provider: "direct" | "apify" | "searchapi";
    apify_actor_id: string;
    has_apify_token: boolean;
    masked_apify_token: string | null;
    has_searchapi_key: boolean;
    masked_searchapi_key: string | null;
    ai_provider: "gemini" | "openai";
    ai_model: string;
    has_ai_api_key: boolean;
    masked_ai_api_key: string | null;
    ai_models_catalog?: AiModelInfo[];
  };
}

interface SpyProviderConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SpyProviderConfigModal: React.FC<SpyProviderConfigModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preferred, setPreferred] = useState<"direct" | "apify" | "searchapi">("direct");
  const [apifyActorId, setApifyActorId] = useState("curious_coder~facebook-ads-library-scraper");
  const [apifyToken, setApifyToken] = useState("");
  const [searchApiKey, setSearchApiKey] = useState("");
  const [maskedApify, setMaskedApify] = useState<string | null>(null);
  const [maskedSearchApi, setMaskedSearchApi] = useState<string | null>(null);
  const [aiModel, setAiModel] = useState("gpt-5-mini");
  const [aiCatalog, setAiCatalog] = useState<AiModelInfo[]>([]);
  const [maskedAiKey, setMaskedAiKey] = useState<string | null>(null);
  const [apifyUnlocked, setApifyUnlocked] = useState(false);
  const [searchUnlocked, setSearchUnlocked] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    setApifyToken("");
    setSearchApiKey("");
    setApifyUnlocked(false);
    setSearchUnlocked(false);
    apiRequest<SpySettingsResponse>("/api/spy/settings")
      .then((res) => {
        setPreferred(res.settings.preferred_provider);
        setApifyActorId(res.settings.apify_actor_id);
        setMaskedApify(res.settings.masked_apify_token);
        setMaskedSearchApi(res.settings.masked_searchapi_key);
        setAiModel(res.settings.ai_model || "gpt-5-mini");
        setAiCatalog(res.settings.ai_models_catalog || []);
        setMaskedAiKey(res.settings.masked_ai_api_key);
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : "Erro ao carregar provedores.", "error");
      })
      .finally(() => setLoading(false));
  }, [isOpen, showToast]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, saving, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest<SpySettingsResponse>("/api/spy/settings", {
        method: "PUT",
        body: JSON.stringify({
          preferred_provider: preferred,
          apify_actor_id: apifyActorId.trim() || undefined,
          apify_token: apifyToken.trim() || undefined,
          searchapi_key: searchApiKey.trim() || undefined,
          ai_model: aiModel,
        }),
      });
      setMaskedApify(res.settings.masked_apify_token);
      setMaskedSearchApi(res.settings.masked_searchapi_key);
      setMaskedAiKey(res.settings.masked_ai_api_key);
      setApifyToken("");
      setSearchApiKey("");
      showToast("Provedores do Espião salvos com sucesso.", "success");
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao salvar provedores.", "error");
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9000] flex items-center justify-center bg-slate-900/60 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="spy-providers-title"
    >
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 max-w-lg w-full overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-blue-600" />
            <h3 id="spy-providers-title" className="text-base font-semibold text-slate-900">
              Provedores de Busca (Meta Ad Library)
            </h3>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Fechar"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {loading ? (
          <div className="py-12 text-center text-slate-400 text-sm">
            <Loader2 className="w-5 h-5 animate-spin inline mr-2" />
            Carregando...
          </div>
        ) : (
          <form onSubmit={handleSubmit} autoComplete="off" className="p-6 space-y-4">
            <div>
              <label htmlFor="spy-pref-provider" className="block text-xs font-medium text-slate-700 mb-1">
                Provedor Preferencial (modo Automático faz fallback se falhar)
              </label>
              <select
                id="spy-pref-provider"
                value={preferred}
                onChange={(e) => setPreferred(e.target.value as "direct" | "apify" | "searchapi")}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 bg-white outline-none focus:border-blue-500"
              >
                <option value="direct">Modo Direto (sem API paga — tenta ler direto da Meta)</option>
                <option value="apify">Apify (US$ 5 grátis/mês — lotes grandes)</option>
                <option value="searchapi">SearchApi.io (resposta rápida 2–4s)</option>
              </select>
            </div>

            <div className="rounded-lg border border-slate-200 p-3.5 space-y-3 bg-slate-50/50">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">Apify (Meta Ad Library Actor)</span>
                {maskedApify && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Configurado ({maskedApify})
                  </span>
                )}
              </div>
              <div>
                <label htmlFor="spy-apify-token" className="block text-[11px] font-medium text-slate-600 mb-1">
                  API Token da Apify (deixe vazio para manter o atual)
                </label>
                <input
                  id="spy-apify-token"
                  name="spy_apify_api_token_field"
                  type="password"
                  autoComplete="new-password"
                  readOnly={!apifyUnlocked}
                  onFocus={() => setApifyUnlocked(true)}
                  value={apifyToken}
                  onChange={(e) => setApifyToken(e.target.value)}
                  placeholder="apify_api_..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label htmlFor="spy-apify-actor" className="block text-[11px] font-medium text-slate-600 mb-1">
                  Actor ID
                </label>
                <input
                  id="spy-apify-actor"
                  name="spy_apify_actor_slug"
                  type="text"
                  autoComplete="off"
                  value={apifyActorId}
                  onChange={(e) => setApifyActorId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 p-3.5 space-y-2.5 bg-slate-50/50">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">SearchApi.io</span>
                {maskedSearchApi && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Configurado ({maskedSearchApi})
                  </span>
                )}
              </div>
              <div>
                <label htmlFor="spy-searchapi-key" className="block text-[11px] font-medium text-slate-600 mb-1">
                  API Key da SearchApi.io (deixe vazio para manter a atual)
                </label>
                <input
                  id="spy-searchapi-key"
                  name="spy_searchapi_secret_field"
                  type="password"
                  autoComplete="new-password"
                  readOnly={!searchUnlocked}
                  onFocus={() => setSearchUnlocked(true)}
                  value={searchApiKey}
                  onChange={(e) => setSearchApiKey(e.target.value)}
                  placeholder="Chave da SearchApi.io"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="rounded-lg border border-purple-200/80 p-3.5 space-y-2.5 bg-purple-50/30">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-purple-900">
                  Modelo OpenAI (chave via OPENAI_API_KEY no .env)
                </span>
                {maskedAiKey && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    .env ativo ({maskedAiKey})
                  </span>
                )}
              </div>
              <SearchableSelect
                value={aiModel}
                options={aiCatalog.map((m) => ({
                  value: m.id,
                  label: `${m.label} — In: US$ ${m.input_usd_per_1m.toFixed(2)} | Out: US$ ${m.output_usd_per_1m.toFixed(2)} / 1M`,
                }))}
                onChange={setAiModel}
                placeholder="Escolha o modelo OpenAI..."
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-sm font-medium text-white disabled:opacity-60 cursor-pointer"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Salvar Provedores
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
};
