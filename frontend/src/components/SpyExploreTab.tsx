import React, { useEffect, useState } from "react";
import { AlertTriangle, BookmarkPlus, CheckSquare, ExternalLink, LayoutGrid, Square, Users } from "lucide-react";

import { apiRequest } from "../lib/api";
import {
  SpyLanguage,
  SpyMediaType,
  SpyOfferCategory,
  SpyProvider,
  loadSpyExplorePrefs,
  saveSpyExplorePrefs,
} from "../lib/spyExplorePrefs";
import { SpyCollectionItem } from "./SpyAdCard";
import { BlockAdvertiserTarget, SpyConfirmBlockModal } from "./SpyConfirmBlockModal";
import { SpyConfirmSaveModal, SpyConfirmSaveOptions } from "./SpyConfirmSaveModal";
import { SpyExploreFiltersBar } from "./SpyExploreFiltersBar";
import { SpyExploreGroupedList } from "./SpyExploreGroupedList";
import { SpySearchResultItem } from "./SpyExploreResultCard";
import { SpySearchProgressModal } from "./SpySearchProgressModal";
import { useToast } from "./ToastProvider";

export type { SpySearchResultItem } from "./SpyExploreResultCard";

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
  const [initialPrefs] = useState(loadSpyExplorePrefs);
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState(initialPrefs.country);
  const [language, setLanguage] = useState<SpyLanguage>(initialPrefs.language);
  const [offerCategory, setOfferCategory] = useState<SpyOfferCategory>(initialPrefs.offerCategory);
  const [mediaType, setMediaType] = useState<SpyMediaType>(initialPrefs.mediaType);
  const [provider, setProvider] = useState<SpyProvider>(initialPrefs.provider);
  const [minDaysMode, setMinDaysMode] = useState<string>(initialPrefs.minDaysMode);
  const [customMinDays, setCustomMinDays] = useState<string>(initialPrefs.customMinDays);
  const [targetCollectionId, setTargetCollectionId] = useState<string>(
    initialPrefs.targetCollectionId
  );

  const effectiveMinDays =
    minDaysMode === "custom" ? Math.max(0, Number(customMinDays) || 0) : Number(minDaysMode) || 0;

  const [searching, setSearching] = useState(false);
  const [response, setResponse] = useState<SpySearchResponse | null>(null);
  const [groupByAdvertiser, setGroupByAdvertiser] = useState(initialPrefs.groupByAdvertiser);

  useEffect(() => {
    saveSpyExplorePrefs(
      {
        country,
        language,
        offerCategory,
        mediaType,
        provider,
        minDaysMode,
        customMinDays,
        targetCollectionId,
        groupByAdvertiser,
      },
      effectiveMinDays
    );
  }, [
    country,
    language,
    offerCategory,
    mediaType,
    provider,
    minDaysMode,
    customMinDays,
    targetCollectionId,
    groupByAdvertiser,
    effectiveMinDays,
  ]);
  const [confirmSaveTarget, setConfirmSaveTarget] = useState<{
    item: SpySearchResultItem;
    key: string;
  } | null>(null);
  const [confirmBlockTarget, setConfirmBlockTarget] = useState<BlockAdvertiserTarget | null>(null);
  const [blockingAdvertiser, setBlockingAdvertiser] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savedKeys, setSavedKeys] = useState<Record<string, boolean>>({});
  const [selectedKeys, setSelectedKeys] = useState<Record<string, boolean>>({});
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchSaving, setBatchSaving] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null);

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
      setSelectedKeys({});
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

  const visibleItemsWithKeys = visibleItems.map((item, idx) => ({
    item,
    key: item.external_ad_id || `${item.page_name}_${idx}`,
  }));
  const selectableVisible = visibleItemsWithKeys.filter(({ key }) => !savedKeys[key]);
  const selectedVisible = selectableVisible.filter(({ key }) => Boolean(selectedKeys[key]));
  const allVisibleSelected =
    selectableVisible.length > 0 && selectedVisible.length === selectableVisible.length;

  const handleToggleSelectKey = (key: string) => {
    setSelectedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleToggleSelectKeys = (keys: string[], select: boolean) => {
    setSelectedKeys((prev) => {
      const next = { ...prev };
      keys.forEach((k) => {
        if (select) next[k] = true;
        else delete next[k];
      });
      return next;
    });
  };

  const handleConfirmBatchSave = async (options: SpyConfirmSaveOptions) => {
    const targets = selectedVisible;
    if (targets.length === 0) return;
    setBatchSaving(true);
    setBatchProgress({ done: 0, total: targets.length });
    let savedOk = 0;
    let failed = 0;

    for (let i = 0; i < targets.length; i += 1) {
      const { item, key } = targets[i];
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
            media_type:
              item.media_type === "video" || item.media_type === "image"
                ? item.media_type
                : "unknown",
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
        savedOk += 1;
        setSavedKeys((prev) => ({ ...prev, [key]: true }));
        setSelectedKeys((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
      } catch {
        failed += 1;
      }
      setBatchProgress({ done: i + 1, total: targets.length });
    }

    setBatchSaving(false);
    setBatchProgress(null);
    setBatchModalOpen(false);
    if (savedOk > 0) onSavedToCollection();

    if (failed === 0) {
      showToast(`${savedOk} anúncio(s) salvos na coleção com sucesso!`, "success");
    } else if (savedOk > 0) {
      showToast(`${savedOk} anúncio(s) salvo(s), ${failed} com falha.`, "error");
    } else {
      showToast("Não foi possível salvar os anúncios selecionados.", "error");
    }
  };

  return (
    <div className="space-y-4">
      <SpyExploreFiltersBar
        query={query}
        country={country}
        language={language}
        offerCategory={offerCategory}
        mediaType={mediaType}
        provider={provider}
        minDaysMode={minDaysMode}
        customMinDays={customMinDays}
        effectiveMinDays={effectiveMinDays}
        targetCollectionId={targetCollectionId}
        collections={collections}
        searching={searching}
        onQueryChange={setQuery}
        onCountryChange={setCountry}
        onLanguageChange={setLanguage}
        onOfferCategoryChange={setOfferCategory}
        onMediaTypeChange={setMediaType}
        onProviderChange={setProvider}
        onMinDaysModeChange={setMinDaysMode}
        onCustomMinDaysChange={setCustomMinDays}
        onTargetCollectionIdChange={setTargetCollectionId}
        onSubmit={handleSearch}
      />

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
            <div className="flex items-center gap-2 flex-wrap">
              {selectableVisible.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    handleToggleSelectKeys(
                      selectableVisible.map((v) => v.key),
                      !allVisibleSelected
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 cursor-pointer"
                >
                  {allVisibleSelected ? (
                    <CheckSquare className="w-3.5 h-3.5 text-blue-600" />
                  ) : (
                    <Square className="w-3.5 h-3.5 text-slate-400" />
                  )}
                  {allVisibleSelected
                    ? "Limpar seleção"
                    : `Selecionar todos (${selectableVisible.length})`}
                </button>
              )}
              {selectedVisible.length > 0 && (
                <button
                  type="button"
                  onClick={() => setBatchModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold shadow-sm cursor-pointer"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  Salvar selecionados ({selectedVisible.length})
                </button>
              )}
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
            selectedKeys={selectedKeys}
            onToggleSelectKey={handleToggleSelectKey}
            onToggleSelectKeys={handleToggleSelectKeys}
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
        item={batchModalOpen ? null : confirmSaveTarget?.item || null}
        batchItems={batchModalOpen ? selectedVisible.map((v) => v.item) : []}
        batchProgress={batchProgress}
        collections={collections}
        defaultCollectionId={targetCollectionId}
        saving={batchModalOpen ? batchSaving : savingKey !== null}
        onCancel={() => {
          if (batchModalOpen) setBatchModalOpen(false);
          else setConfirmSaveTarget(null);
        }}
        onConfirm={batchModalOpen ? handleConfirmBatchSave : handleConfirmSave}
      />

      <SpySearchProgressModal isOpen={searching} query={query.trim()} />
    </div>
  );
};
