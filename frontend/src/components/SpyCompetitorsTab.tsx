import React, { useCallback, useEffect, useState } from "react";
import {
  ExternalLink,
  Flame,
  Loader2,
  Plus,
  Radar,
  RefreshCw,
  Trash2,
} from "lucide-react";

import { apiRequest, formatDateTimeBR } from "../lib/api";
import { PaginatedResponse } from "../types/api";
import { ConfirmModal } from "./ConfirmModal";
import type { SpyCollectionItem } from "./SpyAdCard";
import { SpyConfirmSaveModal, SpyConfirmSaveOptions } from "./SpyConfirmSaveModal";
import { SpyExploreResultCard, SpySearchResultItem } from "./SpyExploreResultCard";
import { SpyCompetitorFormPayload, SpyCompetitorModal } from "./SpyCompetitorModal";
import { SpySearchProgressModal } from "./SpySearchProgressModal";
import { useToast } from "./ToastProvider";

export interface SpyCompetitorItem {
  id: number;
  name: string;
  search_query: string;
  page_id: string | null;
  page_url: string | null;
  country: string;
  notes: string | null;
  is_active: boolean;
  active_ads_count: number;
  scaling_ads_count: number;
  last_status: string;
  last_error: string | null;
  last_checked_at: string | null;
  meta_library_url: string;
}

interface SpyCompetitorsTabProps {
  collections?: SpyCollectionItem[];
  onSavedToCollection: () => void;
}

export const SpyCompetitorsTab: React.FC<SpyCompetitorsTabProps> = ({
  collections = [],
  onSavedToCollection,
}) => {
  const { showToast } = useToast();
  const [items, setItems] = useState<SpyCompetitorItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [checkingId, setCheckingId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SpyCompetitorItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmSaveAd, setConfirmSaveAd] = useState<SpySearchResultItem | null>(null);
  const [savingAd, setSavingAd] = useState(false);
  const [savedKeys, setSavedKeys] = useState<Set<string>>(() => new Set());
  const [lastCheckedAds, setLastCheckedAds] = useState<{
    competitorName: string;
    ads: SpySearchResultItem[];
  } | null>(null);

  const loadCompetitors = useCallback(() => {
    setLoading(true);
    return apiRequest<PaginatedResponse<SpyCompetitorItem>>("/api/spy/competitors?limit=50")
      .then((res) => setItems(res.items))
      .catch((err) => {
        showToast(err instanceof Error ? err.message : "Erro ao carregar concorrentes.", "error");
      })
      .finally(() => setLoading(false));
  }, [showToast]);

  useEffect(() => {
    loadCompetitors();
  }, [loadCompetitors]);

  const handleCreate = async (payload: SpyCompetitorFormPayload) => {
    setSaving(true);
    try {
      await apiRequest("/api/spy/competitors", {
        method: "POST",
        body: JSON.stringify({
          ...payload,
          page_url: payload.page_url || null,
          notes: payload.notes || null,
        }),
      });
      showToast(`Concorrente "${payload.name}" adicionado ao Radar!`, "success");
      setModalOpen(false);
      await loadCompetitors();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao adicionar concorrente.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleCheckNow = async (comp: SpyCompetitorItem) => {
    setCheckingId(comp.id);
    try {
      const res = await apiRequest<{
        competitor: SpyCompetitorItem;
        search_result: { items: SpySearchResultItem[]; blocked_reason?: string | null };
      }>(`/api/spy/competitors/${comp.id}/check`, { method: "POST" });
      await loadCompetitors();
      const found = res.search_result.items || [];
      if (found.length > 0) {
        setLastCheckedAds({ competitorName: comp.name, ads: found });
        showToast(
          `${comp.name}: ${found.length} anúncio(s) ativo(s) encontrado(s).`,
          "success"
        );
      } else if (res.search_result.blocked_reason) {
        showToast(res.search_result.blocked_reason, "error");
      } else {
        showToast(`Nenhum anúncio ativo encontrado para "${comp.name}".`, "success");
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao verificar concorrente.", "error");
    } finally {
      setCheckingId(null);
    }
  };

  const handleConfirmSaveAd = async (options: SpyConfirmSaveOptions) => {
    if (!confirmSaveAd) return;
    setSavingAd(true);
    try {
      await apiRequest("/api/spy/ads", {
        method: "POST",
        body: JSON.stringify({
          collection_id: options.collectionId,
          source_provider: confirmSaveAd.source_provider,
          external_ad_id: confirmSaveAd.external_ad_id,
          page_name: confirmSaveAd.page_name,
          ad_library_url: confirmSaveAd.ad_library_url,
          media_type:
            confirmSaveAd.media_type === "video" || confirmSaveAd.media_type === "image"
              ? confirmSaveAd.media_type
              : "unknown",
          original_media_url: confirmSaveAd.original_media_url,
          destination_url: confirmSaveAd.destination_url,
          headline: confirmSaveAd.headline,
          ad_copy: confirmSaveAd.ad_copy,
          started_at: confirmSaveAd.started_at,
          variations_count: confirmSaveAd.variations_count,
          download_media: options.downloadMedia,
          capture_funnel: options.captureFunnel,
        }),
      });
      const saveKey = confirmSaveAd.external_ad_id || `${confirmSaveAd.page_name}-${confirmSaveAd.headline || ""}`;
      setSavedKeys((prev) => new Set(prev).add(saveKey));
      showToast(`Anúncio de "${confirmSaveAd.page_name}" salvo na coleção!`, "success");
      setConfirmSaveAd(null);
      onSavedToCollection();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao salvar anúncio.", "error");
    } finally {
      setSavingAd(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/spy/competitors/${deleteTarget.id}`, { method: "DELETE" });
      showToast(`"${deleteTarget.name}" removido do Radar.`, "success");
      setDeleteTarget(null);
      await loadCompetitors();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao excluir concorrente.", "error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200/80 p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Radar de Concorrentes ({items.length})
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Cadastre as páginas que você quer monitorar para checar novos anúncios e criativos em escala com 1 clique.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-medium cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Novo Concorrente
        </button>
      </div>

      {loading ? (
        <div className="bg-white rounded-xl border border-slate-200/80 py-14 text-center text-slate-400 text-sm">
          <Loader2 className="w-5 h-5 animate-spin inline mr-2" />
          Carregando radar...
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200/80 py-12 px-6 text-center">
          <Radar className="w-9 h-9 text-slate-300 mx-auto mb-2.5" />
          <p className="text-sm font-medium text-slate-700">Nenhum concorrente cadastrado no Radar.</p>
          <p className="text-xs text-slate-500 mt-1">
            Adicione as páginas principais do seu nicho para acompanhar anúncios ativos e escalando.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {items.map((comp) => (
            <article
              key={comp.id}
              className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-sm flex flex-col gap-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h4 className="text-sm font-semibold text-slate-900 truncate">{comp.name}</h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Busca: <span className="font-medium text-slate-700">{comp.search_query}</span> • {comp.country}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(comp)}
                  aria-label={`Excluir concorrente ${comp.name}`}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="rounded-lg bg-slate-50 border border-slate-100 py-2">
                  <p className="text-lg font-bold text-slate-900">{comp.active_ads_count}</p>
                  <span className="text-[10px] text-slate-500 uppercase font-medium">Ativos</span>
                </div>
                <div className="rounded-lg bg-emerald-50/70 border border-emerald-100 py-2">
                  <p className="text-lg font-bold text-emerald-700 inline-flex items-center gap-1">
                    <Flame className="w-4 h-4" />
                    {comp.scaling_ads_count}
                  </p>
                  <span className="block text-[10px] text-emerald-700 uppercase font-medium">Escalando</span>
                </div>
              </div>

              {comp.notes && <p className="text-xs text-slate-600 line-clamp-2">{comp.notes}</p>}
              {comp.last_error && (
                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 line-clamp-2">
                  {comp.last_error}
                </p>
              )}

              <p className="text-[11px] text-slate-400 mt-auto">
                Última checagem: {comp.last_checked_at ? formatDateTimeBR(comp.last_checked_at) : "Nunca"}
              </p>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                <a
                  href={comp.meta_library_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Abrir na Meta
                </a>

                <button
                  type="button"
                  disabled={checkingId === comp.id}
                  onClick={() => handleCheckNow(comp)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium disabled:opacity-60 cursor-pointer"
                >
                  {checkingId === comp.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  Verificar agora
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {lastCheckedAds && lastCheckedAds.ads.length > 0 && (
        <div className="bg-white rounded-xl border border-blue-200/80 p-4 space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-900">
              Anúncios encontrados de &quot;{lastCheckedAds.competitorName}&quot; ({lastCheckedAds.ads.length})
            </h4>
            <button
              type="button"
              onClick={() => setLastCheckedAds(null)}
              className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Fechar lista
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {lastCheckedAds.ads.map((ad, idx) => {
              const adKey = ad.external_ad_id || `${ad.page_name}-${ad.headline || ""}-${idx}`;
              const isSaved = savedKeys.has(
                ad.external_ad_id || `${ad.page_name}-${ad.headline || ""}`
              );
              const isSavingThis =
                savingAd &&
                confirmSaveAd !== null &&
                (confirmSaveAd.external_ad_id || `${confirmSaveAd.page_name}-${confirmSaveAd.headline || ""}`) ===
                  (ad.external_ad_id || `${ad.page_name}-${ad.headline || ""}`);
              return (
                <SpyExploreResultCard
                  key={adKey}
                  item={ad}
                  isSaved={isSaved}
                  isSaving={isSavingThis}
                  onQuickSave={() => setConfirmSaveAd(ad)}
                />
              );
            })}
          </div>
        </div>
      )}

      <SpySearchProgressModal
        isOpen={checkingId !== null}
        query={items.find((c) => c.id === checkingId)?.name || ""}
        subtitle="Consultando os anúncios ativos e em escala deste concorrente..."
      />

      <SpyConfirmSaveModal
        item={confirmSaveAd}
        collections={collections}
        saving={savingAd}
        onCancel={() => setConfirmSaveAd(null)}
        onConfirm={handleConfirmSaveAd}
      />

      <SpyCompetitorModal
        isOpen={modalOpen}
        saving={saving}
        onClose={() => setModalOpen(false)}
        onSubmit={handleCreate}
      />

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Remover concorrente do Radar?"
        description={
          deleteTarget
            ? `Tem certeza que deseja remover "${deleteTarget.name}" do Radar de Concorrentes? Os anúncios já salvos na sua coleção não serão apagados.`
            : ""
        }
        confirmLabel="Remover concorrente"
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};
