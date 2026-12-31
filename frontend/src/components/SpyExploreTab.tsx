import React, { useEffect, useState } from "react";
import { AlertTriangle, ExternalLink, LayoutGrid, Loader2, Search, Users } from "lucide-react";

import { apiRequest } from "../lib/api";
import { SpyCollectionItem } from "./SpyAdCard";
import { BlockAdvertiserTarget, SpyConfirmBlockModal } from "./SpyConfirmBlockModal";
import { SpyConfirmSaveModal, SpyConfirmSaveOptions } from "./SpyConfirmSaveModal";
import { SpyExploreGroupedList } from "./SpyExploreGroupedList";
import { SpySearchResultItem } from "./SpyExploreResultCard";
import { SpySearchProgressModal } from "./SpySearchProgressModal";
import { useToast } from "./ToastProvider";

export type { SpySearchResultItem } from "./SpyExploreResultCard";

const MIN_DAYS_STORAGE_KEY = "lucroads_spy_min_active_days_v1";
const PRESET_DAYS_VALUES = new Set(["0", "3", "7", "10", "15", "30", "60"]);

interface SpySearchResponse {
  items: SpySearchResultItem[];
  total: number;
  total_before_filters?: number;
  blocked_filtered_count?: number;
  provider_used: string;
  fallback_notice: string | null;
  blocked_reason: string | null;
  meta_library_url: string;
}

interface SpyExploreTabProps {
  collections: SpyCollectionItem[];
  isAdmin: boolean;
  onOpenProviders: () => void;
  onSavedToCollection: () => void;
  onBlacklistChanged?: () => void;
}

export const SpyExploreTab: React.FC<SpyExploreTabProps> = ({
  collections,
  isAdmin,
  onOpenProviders,
  onSavedToCollection,
  onBlacklistChanged,
}) => {
  const { showToast } = useToast();
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState("BR");
  const [language, setLanguage] = useState<"pt" | "all" | "es" | "en">("pt");
  const [offerCategory, setOfferCategory] = useState<
    "all" | "infoproduto" | "ecommerce" | "app" | "instagram" | "whatsapp"
  >("all");
  const [mediaType, setMediaType] = useState<"all" | "video" | "image">("all");
  const [provider, setProvider] = useState<"auto" | "direct" | "apify" | "searchapi">("auto");
  const [minDaysMode, setMinDaysMode] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(MIN_DAYS_STORAGE_KEY);
      if (!saved) return "0";
      return PRESET_DAYS_VALUES.has(saved) ? saved : "custom";
    } catch {
      return "0";
    }
  });
  const [customMinDays, setCustomMinDays] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(MIN_DAYS_STORAGE_KEY);
      if (saved && !PRESET_DAYS_VALUES.has(saved)) return saved;
      return "10";
    } catch {
      return "10";
    }
  });
  const [targetCollectionId, setTargetCollectionId] = useState<string>("");

  const effectiveMinDays =
    minDaysMode === "custom" ? Math.max(0, Number(customMinDays) || 0) : Number(minDaysMode) || 0;

  useEffect(() => {
    try {
      localStorage.setItem(MIN_DAYS_STORAGE_KEY, String(effectiveMinDays));
    } catch {
      // ignora erro em modo privado
    }
  }, [effectiveMinDays]);

  const [searching, setSearching] = useState(false);
  const [response, setResponse] = useState<SpySearchResponse | null>(null);
  const [groupByAdvertiser, setGroupByAdvertiser] = useState(true);
  const [confirmSaveTarget, setConfirmSaveTarget] = useState<{
    item: SpySearchResultItem;
    key: string;
  } | null>(null);
  const [confirmBlockTarget, setConfirmBlockTarget] = useState<BlockAdvertiserTarget | null>(null);
  const [blockingAdvertiser, setBlockingAdvertiser] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savedKeys, setSavedKeys] = useState<Record<string, boolean>>({});

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim().length < 2) {
      showToast("Digite pelo menos 2 caracteres para buscar.", "error");
      return;
    }
    setSearching(true);
    try {
      const res = await apiRequest<SpySearchResponse>("/api/spy/search", {
        method: "POST",
        body: JSON.stringify({
          query: query.trim(),
          country,
          media_type: mediaType,
          active_only: true,
          only_scaling: false,
          min_active_days: effectiveMinDays,
          language,
          offer_category: offerCategory,
          provider,
          limit: 20,
        }),
      });
      setResponse(res);
      if (res.items.length > 0) {
        showToast(`${res.items.length} anúncio(s) encontrado(s) via ${res.provider_used}.`, "success");
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao buscar anúncios.", "error");
    } finally {
      setSearching(false);
    }
  };

  const handleConfirmSave = async (options: SpyConfirmSaveOptions) => {
    if (!confirmSaveTarget) return;
    const { item, key } = confirmSaveTarget;
    setSavingKey(key);
    try {
      await apiRequest("/api/spy/ads", {
        method: "POST",
        body: JSON.stringify({
          collection_id: options.collectionId,
          source_provider: item.source_provider,
          external_ad_id: item.external_ad_id,
          page_name: item.page_name,
          page_url: item.page_url,
          ad_library_url: item.ad_library_url,
          media_type: item.media_type === "video" || item.media_type === "image" ? item.media_type : "unknown",
          original_media_url: item.original_media_url,
          thumbnail_url: item.thumbnail_url,
          ad_copy: item.ad_copy,
          headline: item.headline,
          cta_text: item.cta_text,
          destination_url: item.destination_url,
          started_at: item.started_at,
          variations_count: item.variations_count,
          download_media: options.downloadMedia,
          capture_funnel: options.captureFunnel,
        }),
      });
      setSavedKeys((prev) => ({ ...prev, [key]: true }));
      setConfirmSaveTarget(null);
      showToast(`"${item.page_name}" salvo na coleção!`, "success");
      onSavedToCollection();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao salvar anúncio.", "error");
    } finally {
      setSavingKey(null);
    }
  };

  const handleConfirmBlock = async (reason: string) => {
    if (!confirmBlockTarget) return;
    setBlockingAdvertiser(true);
    try {
      await apiRequest("/api/spy/blacklist", {
        method: "POST",
        body: JSON.stringify({
          page_name: confirmBlockTarget.pageName,
          page_id: confirmBlockTarget.pageId,
          reason: reason || null,
        }),
      });
      const normBlocked = confirmBlockTarget.pageName.trim().toLowerCase();
      setResponse((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.filter(
                (it) => (it.page_name || "").trim().toLowerCase() !== normBlocked
              ),
              blocked_filtered_count:
                (prev.blocked_filtered_count || 0) + confirmBlockTarget.count,
            }
          : prev
      );
      showToast(`"${confirmBlockTarget.pageName}" adicionado à Blacklist!`, "success");
      setConfirmBlockTarget(null);
      onBlacklistChanged?.();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao bloquear anunciante.", "error");
    } finally {
      setBlockingAdvertiser(false);
    }
  };

  const visibleItems = response
    ? response.items
        .filter((it) => offerCategory === "all" || !it.offer_category || it.offer_category === offerCategory)
        .filter((it) => effectiveMinDays <= 0 || it.active_days >= effectiveMinDays)
        .map((it) =>
          effectiveMinDays > 0 && it.active_days >= effectiveMinDays
            ? { ...it, scale_status: "scaling" }
            : it
        )
    : [];

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleSearch}
        autoComplete="off"
        className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-sm space-y-3"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              name="spy_explore_theme"
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Digite o tema ou concorrente (ex.: mapa astral, astrologia, signos)..."
              className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-800 outline-none focus:border-blue-500"
            />
          </div>

          <button
            type="submit"
            disabled={searching}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-60 cursor-pointer"
          >
            {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Buscar Anúncios
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <select
            aria-label="País da busca"
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700"
          >
            <option value="BR">País: Brasil (BR)</option>
            <option value="US">Estados Unidos (US)</option>
            <option value="PT">Portugal (PT)</option>
            <option value="ES">Espanha (ES)</option>
            <option value="ALL">Todos</option>
          </select>

          <select
            aria-label="Idioma dos anúncios"
            value={language}
            onChange={(e) => setLanguage(e.target.value as "pt" | "all" | "es" | "en")}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700"
          >
            <option value="pt">Idioma: Português (PT)</option>
            <option value="all">Idioma: Todos</option>
            <option value="es">Espanhol (ES)</option>
            <option value="en">Inglês (EN)</option>
          </select>

          <select
            aria-label="Tipo de oferta"
            value={offerCategory}
            onChange={(e) =>
              setOfferCategory(
                e.target.value as
                  | "all"
                  | "infoproduto"
                  | "ecommerce"
                  | "app"
                  | "instagram"
                  | "whatsapp"
              )
            }
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700"
          >
            <option value="all">Oferta: Todas</option>
            <option value="infoproduto">Só Infoproduto</option>
            <option value="ecommerce">Só E-commerce / Loja</option>
            <option value="app">Só Aplicativo (App)</option>
            <option value="instagram">Só Instagram / Perfil</option>
            <option value="whatsapp">Só WhatsApp / Direct</option>
          </select>

          <select
            aria-label="Tipo de mídia na busca"
            value={mediaType}
            onChange={(e) => setMediaType(e.target.value as "all" | "video" | "image")}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700"
          >
            <option value="all">Mídia: Todas</option>
            <option value="video">Somente Vídeos</option>
            <option value="image">Somente Imagens</option>
          </select>

          <select
            aria-label="Motor de busca"
            value={provider}
            onChange={(e) => setProvider(e.target.value as "auto" | "direct" | "apify" | "searchapi")}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700"
          >
            <option value="auto">Motor: Automático (com fallback)</option>
            <option value="direct">Modo Direto (sem API)</option>
            <option value="apify">Apify</option>
            <option value="searchapi">SearchApi.io</option>
          </select>

          <div className="inline-flex items-center gap-1.5">
            <select
              aria-label="Mínimo de dias escalando"
              value={minDaysMode}
              onChange={(e) => setMinDaysMode(e.target.value)}
              className={`rounded-lg border px-2.5 py-1.5 font-medium transition-colors ${
                effectiveMinDays > 0
                  ? "bg-emerald-50 border-emerald-300 text-emerald-700"
                  : "bg-white border-slate-200 text-slate-700"
              }`}
            >
              <option value="0">Escala: Qualquer tempo</option>
              <option value="3">Escalando: 3+ dias</option>
              <option value="7">Escalando: 7+ dias (1 semana)</option>
              <option value="10">Escalando: 10+ dias</option>
              <option value="15">Escalando: 15+ dias</option>
              <option value="30">Escalando: 30+ dias (1 mês)</option>
              <option value="60">Escalando: 60+ dias</option>
              <option value="custom">Personalizado (dias)...</option>
            </select>

            {minDaysMode === "custom" && (
              <div className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50/70 px-2 py-1">
                <input
                  type="number"
                  aria-label="Dias personalizados para escalando"
                  min={1}
                  max={3650}
                  value={customMinDays}
                  onChange={(e) => setCustomMinDays(e.target.value)}
                  className="w-14 bg-white rounded border border-emerald-200 px-1.5 py-0.5 text-xs text-slate-800 text-center outline-none focus:border-emerald-500"
                />
                <span className="text-[11px] font-medium text-emerald-800">dias+</span>
              </div>
            )}
          </div>

          {collections.length > 0 && (
            <select
              aria-label="Pasta destino ao salvar"
              value={targetCollectionId}
              onChange={(e) => setTargetCollectionId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700 ml-auto"
            >
              <option value="">Salvar em: Sem pasta</option>
              {collections.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  Salvar em: {c.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </form>

      {response?.fallback_notice && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900">
          {response.fallback_notice}
        </div>
      )}

      {response?.blocked_reason && response.items.length === 0 && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 space-y-2.5">
          <div className="flex items-start gap-2.5 text-sm text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Consulta direta indisponível no momento</p>
              <p className="text-xs mt-0.5 leading-relaxed">{response.blocked_reason}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {isAdmin && (
              <button
                type="button"
                onClick={onOpenProviders}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium cursor-pointer"
              >
                Configurar Apify / SearchApi.io
              </button>
            )}
            <a
              href={response.meta_library_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-amber-900 text-xs font-medium hover:bg-amber-100/50"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Abrir essa busca na Biblioteca da Meta
            </a>
          </div>
        </div>
      )}

      {response && response.items.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 px-1">
            <span>
              Exibindo <strong>{visibleItems.length}</strong> anúncio(s) de{" "}
              <strong>
                {new Set(visibleItems.map((i) => (i.page_name || "").trim().toLowerCase())).size}
              </strong>{" "}
              anunciante(s)
              {response.total_before_filters && response.total_before_filters > visibleItems.length
                ? ` (filtrados de ${response.total_before_filters} coletados)`
                : ""}
              {response.blocked_filtered_count && response.blocked_filtered_count > 0
                ? ` • ${response.blocked_filtered_count} ocultado(s) pela Blacklist`
                : ""}
            </span>
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setGroupByAdvertiser(true)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                    groupByAdvertiser
                      ? "bg-blue-600 text-white"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Users className="w-3 h-3" />
                  Por Anunciante
                </button>
                <button
                  type="button"
                  onClick={() => setGroupByAdvertiser(false)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                    !groupByAdvertiser
                      ? "bg-blue-600 text-white"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <LayoutGrid className="w-3 h-3" />
                  Grade Solta
                </button>
              </div>
              <button
                type="button"
                onClick={() => setResponse(null)}
                className="text-slate-500 hover:text-slate-800 underline cursor-pointer"
              >
                Limpar resultados
              </button>
            </div>
          </div>

          <SpyExploreGroupedList
            items={visibleItems}
            groupByAdvertiser={groupByAdvertiser}
            savedKeys={savedKeys}
            savingKey={savingKey}
            onRequestSave={(item, key) => setConfirmSaveTarget({ item, key })}
            onRequestBlock={setConfirmBlockTarget}
          />
        </div>
      )}

      <SpyConfirmBlockModal
        target={confirmBlockTarget}
        blocking={blockingAdvertiser}
        onCancel={() => setConfirmBlockTarget(null)}
        onConfirm={handleConfirmBlock}
      />

      <SpyConfirmSaveModal
        item={confirmSaveTarget?.item || null}
        collections={collections}
        defaultCollectionId={targetCollectionId}
        saving={savingKey !== null}
        onCancel={() => setConfirmSaveTarget(null)}
        onConfirm={handleConfirmSave}
      />

      <SpySearchProgressModal isOpen={searching} query={query.trim()} />
    </div>
  );
};
