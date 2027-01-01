import React, { useCallback, useEffect, useState } from "react";
import { Ban, Bookmark, Cloud, Compass, ExternalLink, KeyRound, Plus, Radar } from "lucide-react";

import { apiRequest } from "../lib/api";
import { PaginatedResponse } from "../types/api";
import { ConfirmModal } from "../components/ConfirmModal";
import { SpyCollectionItem, SpySavedAdItem } from "../components/SpyAdCard";
import { SpyAiAnalysisModal } from "../components/SpyAiAnalysisModal";
import { SpyBlacklistModal } from "../components/SpyBlacklistModal";
import { SpyCollectionModal } from "../components/SpyCollectionModal";
import { SpyAdsResponse, SpyCollectionTab } from "../components/SpyCollectionTab";
import { SpyCompetitorsTab } from "../components/SpyCompetitorsTab";
import { SpyExploreTab } from "../components/SpyExploreTab";
import { SpyFunnelModal } from "../components/SpyFunnelModal";
import { SpyProviderConfigModal } from "../components/SpyProviderConfigModal";
import { SpySaveAdFormPayload, SpySaveAdModal } from "../components/SpySaveAdModal";
import { SpyTranscriptModal } from "../components/SpyTranscriptModal";
import { useToast } from "../components/ToastProvider";

interface SpyPageProps {
  userRole?: string;
}

export const SpyPage: React.FC<SpyPageProps> = ({ userRole = "user" }) => {
  const { showToast } = useToast();
  const isAdmin = userRole === "admin" || userRole === "super_admin";
  const [activeTab, setActiveTab] = useState<"collection" | "explore" | "competitors">("collection");
  const [providersModalOpen, setProvidersModalOpen] = useState(false);
  const [blacklistModalOpen, setBlacklistModalOpen] = useState(false);
  const [blacklistCount, setBlacklistCount] = useState(0);

  const [collections, setCollections] = useState<SpyCollectionItem[]>([]);
  const [selectedCollectionId, setSelectedCollectionId] = useState<number | null>(null);
  const [adsData, setAdsData] = useState<SpyAdsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [scaleFilter, setScaleFilter] = useState("all");
  const [funnelFilter, setFunnelFilter] = useState("all");
  const [mediaFilter, setMediaFilter] = useState("all");
  const [page, setPage] = useState(1);

  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [savingAd, setSavingAd] = useState(false);
  const [colModalOpen, setColModalOpen] = useState(false);
  const [savingCol, setSavingCol] = useState(false);

  const [deleteAdTarget, setDeleteAdTarget] = useState<SpySavedAdItem | null>(null);
  const [deletingAd, setDeletingAd] = useState(false);
  const [deleteColTarget, setDeleteColTarget] = useState<SpyCollectionItem | null>(null);
  const [deletingCol, setDeletingCol] = useState(false);
  const [analyzeTarget, setAnalyzeTarget] = useState<SpySavedAdItem | null>(null);
  const [funnelTarget, setFunnelTarget] = useState<SpySavedAdItem | null>(null);
  const [transcriptTarget, setTranscriptTarget] = useState<SpySavedAdItem | null>(null);

  const loadCollections = useCallback(() => {
    return apiRequest<PaginatedResponse<SpyCollectionItem>>("/api/spy/collections?limit=100")
      .then((res) => setCollections(res.items))
      .catch(() => {});
  }, []);

  const loadBlacklistCount = useCallback(() => {
    return apiRequest<PaginatedResponse<unknown>>("/api/spy/blacklist?limit=1")
      .then((res) => setBlacklistCount(res.total || 0))
      .catch(() => {});
  }, []);

  const loadAds = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), limit: "12" });
    if (selectedCollectionId !== null) params.set("collection_id", String(selectedCollectionId));
    if (search.trim()) params.set("search", search.trim());
    if (scaleFilter !== "all") params.set("scale_status", scaleFilter);
    if (funnelFilter !== "all") params.set("funnel_type", funnelFilter);
    if (mediaFilter !== "all") params.set("media_type", mediaFilter);

    return apiRequest<SpyAdsResponse>(`/api/spy/ads?${params.toString()}`)
      .then(setAdsData)
      .catch((err) => {
        showToast(err instanceof Error ? err.message : "Erro ao carregar coleção do Espião.", "error");
      })
      .finally(() => setLoading(false));
  }, [page, selectedCollectionId, search, scaleFilter, funnelFilter, mediaFilter, showToast]);

  useEffect(() => {
    loadCollections();
    loadBlacklistCount();
  }, [loadCollections, loadBlacklistCount]);

  useEffect(() => {
    loadAds();
  }, [loadAds]);

  const handleCreateCollection = async (name: string, description: string) => {
    setSavingCol(true);
    try {
      await apiRequest("/api/spy/collections", {
        method: "POST",
        body: JSON.stringify({ name, description: description || null, color: "blue" }),
      });
      showToast(`Pasta "${name}" criada com sucesso.`, "success");
      setColModalOpen(false);
      await loadCollections();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao criar pasta.", "error");
    } finally {
      setSavingCol(false);
    }
  };

  const handleSaveAd = async (payload: SpySaveAdFormPayload) => {
    setSavingAd(true);
    try {
      const res = await apiRequest<{ item: SpySavedAdItem; media_warning?: string | null }>(
        "/api/spy/ads",
        { method: "POST", body: JSON.stringify(payload) }
      );
      showToast(
        res.media_warning
          ? `Anúncio salvo (aviso na mídia: ${res.media_warning})`
          : `Anúncio de "${res.item.page_name}" salvo na coleção!`,
        "success"
      );
      setSaveModalOpen(false);
      setPage(1);
      await Promise.all([loadCollections(), loadAds()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao salvar anúncio.", "error");
    } finally {
      setSavingAd(false);
    }
  };

  const handleConfirmDeleteAd = async () => {
    if (!deleteAdTarget) return;
    setDeletingAd(true);
    try {
      await apiRequest(`/api/spy/ads/${deleteAdTarget.id}`, { method: "DELETE" });
      showToast(`Anúncio de "${deleteAdTarget.page_name}" removido.`, "success");
      setDeleteAdTarget(null);
      await Promise.all([loadCollections(), loadAds()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao excluir anúncio.", "error");
    } finally {
      setDeletingAd(false);
    }
  };

  const handleConfirmDeleteCollection = async () => {
    if (!deleteColTarget) return;
    setDeletingCol(true);
    try {
      await apiRequest(`/api/spy/collections/${deleteColTarget.id}`, { method: "DELETE" });
      showToast(`Pasta "${deleteColTarget.name}" excluída.`, "success");
      if (selectedCollectionId === deleteColTarget.id) setSelectedCollectionId(null);
      setDeleteColTarget(null);
      await Promise.all([loadCollections(), loadAds()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao excluir pasta.", "error");
    } finally {
      setDeletingCol(false);
    }
  };

  const metaLibrarySearchUrl = `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=BR&q=${encodeURIComponent(
    search.trim() || "astrologia"
  )}&search_type=keyword_unordered&media_type=all`;

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200/80 p-4 sm:p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <Radar className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-semibold text-slate-900">
                Espião de Anúncios &amp; Coleção (Swipe File)
              </h2>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                  adsData?.summary.b2_configured
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                <Cloud className="w-3 h-3" />
                {adsData?.summary.b2_configured ? "Backblaze B2 ativo" : "Storage local (fallback)"}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Busque anúncios ativos na Meta Ad Library e salve criativos vencedores com backup de mídia.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setBlacklistModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-red-50 hover:border-red-200 hover:text-red-700 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
          >
            <Ban className="w-3.5 h-3.5 text-red-500" />
            Blacklist ({blacklistCount})
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setProvidersModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5 text-blue-600" />
              Provedores
            </button>
          )}
          <a
            href={metaLibrarySearchUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Abrir Biblioteca da Meta
          </a>
          <button
            type="button"
            onClick={() => setSaveModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-medium transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Salvar Anúncio
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200/80 p-1 inline-flex items-center gap-1 shadow-sm">
        <button
          type="button"
          onClick={() => setActiveTab("collection")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
            activeTab === "collection"
              ? "bg-blue-600 text-white shadow-sm"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
          }`}
        >
          <Bookmark className="w-4 h-4" />
          Minha Coleção ({adsData?.summary.total_saved ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("explore")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
            activeTab === "explore"
              ? "bg-blue-600 text-white shadow-sm"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
          }`}
        >
          <Compass className="w-4 h-4" />
          Explorar (Buscar Anúncios)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("competitors")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
            activeTab === "competitors"
              ? "bg-blue-600 text-white shadow-sm"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
          }`}
        >
          <Radar className="w-4 h-4" />
          Radar de Concorrentes
        </button>
      </div>

      <div className={activeTab === "explore" ? "block" : "hidden"}>
        <SpyExploreTab
          collections={collections}
          isAdmin={isAdmin}
          onOpenProviders={() => setProvidersModalOpen(true)}
          onSavedToCollection={() => {
            loadCollections();
            loadAds();
          }}
          onBlacklistChanged={() => loadBlacklistCount()}
        />
      </div>

      {activeTab === "competitors" && (
        <SpyCompetitorsTab
          collections={collections}
          onSavedToCollection={() => {
            loadCollections();
            loadAds();
          }}
        />
      )}

      {activeTab === "collection" && (
        <SpyCollectionTab
          collections={collections}
          selectedCollectionId={selectedCollectionId}
          adsData={adsData}
          loading={loading}
          search={search}
          scaleFilter={scaleFilter}
          funnelFilter={funnelFilter}
          mediaFilter={mediaFilter}
          page={page}
          onSelectCollection={(id) => {
            setSelectedCollectionId(id);
            setPage(1);
          }}
          onOpenNewCollection={() => setColModalOpen(true)}
          onDeleteCollection={setDeleteColTarget}
          onDeleteAd={setDeleteAdTarget}
          onAnalyzeAd={setAnalyzeTarget}
          onInspectFunnel={setFunnelTarget}
          onTranscribeAd={setTranscriptTarget}
          onSearchChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          onScaleFilterChange={(v) => {
            setScaleFilter(v);
            setPage(1);
          }}
          onFunnelFilterChange={(v) => {
            setFunnelFilter(v);
            setPage(1);
          }}
          onMediaFilterChange={(v) => {
            setMediaFilter(v);
            setPage(1);
          }}
          onPageChange={setPage}
        />
      )}

      <SpyProviderConfigModal isOpen={providersModalOpen} onClose={() => setProvidersModalOpen(false)} />
      <SpyBlacklistModal
        isOpen={blacklistModalOpen}
        onClose={() => setBlacklistModalOpen(false)}
        onChanged={() => loadBlacklistCount()}
      />
      <SpyAiAnalysisModal
        ad={analyzeTarget}
        onClose={() => setAnalyzeTarget(null)}
        onAnalyzed={() => loadAds()}
      />
      <SpyFunnelModal
        ad={funnelTarget}
        onClose={() => setFunnelTarget(null)}
        onUpdated={() => loadAds()}
      />
      <SpyTranscriptModal
        ad={transcriptTarget}
        onClose={() => setTranscriptTarget(null)}
        onTranscribed={() => loadAds()}
      />
      <SpySaveAdModal
        isOpen={saveModalOpen}
        saving={savingAd}
        collections={collections}
        defaultCollectionId={selectedCollectionId}
        onClose={() => setSaveModalOpen(false)}
        onSubmit={handleSaveAd}
      />
      <SpyCollectionModal
        isOpen={colModalOpen}
        saving={savingCol}
        onClose={() => setColModalOpen(false)}
        onSubmit={handleCreateCollection}
      />
      <ConfirmModal
        isOpen={Boolean(deleteAdTarget)}
        title="Excluir anúncio da coleção?"
        description={
          deleteAdTarget
            ? `Tem certeza que deseja excluir o anúncio de "${deleteAdTarget.page_name}"? A cópia da mídia armazenada também será removida.`
            : ""
        }
        confirmLabel="Excluir anúncio"
        loading={deletingAd}
        onCancel={() => setDeleteAdTarget(null)}
        onConfirm={handleConfirmDeleteAd}
      />
      <ConfirmModal
        isOpen={Boolean(deleteColTarget)}
        title="Excluir pasta?"
        description={
          deleteColTarget
            ? `Tem certeza que deseja excluir a pasta "${deleteColTarget.name}"? Os anúncios dentro dela serão mantidos em "Todos".`
            : ""
        }
        confirmLabel="Excluir pasta"
        loading={deletingCol}
        onCancel={() => setDeleteColTarget(null)}
        onConfirm={handleConfirmDeleteCollection}
      />
    </div>
  );
};
