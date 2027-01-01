import { useState } from "react";

import { apiRequest } from "../lib/api";
import { SpyConfirmSaveOptions } from "../components/SpyConfirmSaveModal";
import { SpySearchResultItem } from "../components/SpyExploreResultCard";
import { useToast } from "../components/ToastProvider";

function buildSaveAdPayload(item: SpySearchResultItem, options: SpyConfirmSaveOptions) {
  return {
    collection_id: options.collectionId,
    source_provider: item.source_provider,
    external_ad_id: item.external_ad_id,
    page_name: item.page_name,
    page_url: item.page_url,
    ad_library_url: item.ad_library_url,
    media_type:
      item.media_type === "video" || item.media_type === "image" ? item.media_type : "unknown",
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
  };
}

interface UseSpyExploreSaveParams {
  visibleItems: SpySearchResultItem[];
  onSavedToCollection: () => void;
}

export function useSpyExploreSave({
  visibleItems,
  onSavedToCollection,
}: UseSpyExploreSaveParams) {
  const { showToast } = useToast();
  const [confirmSaveTarget, setConfirmSaveTarget] = useState<{
    item: SpySearchResultItem;
    key: string;
  } | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savedKeys, setSavedKeys] = useState<Record<string, boolean>>({});
  const [selectedKeys, setSelectedKeys] = useState<Record<string, boolean>>({});
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchSaving, setBatchSaving] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null);

  const visibleItemsWithKeys = visibleItems.map((item, idx) => ({
    item,
    key: item.external_ad_id || `${item.page_name}_${idx}`,
  }));
  const selectableVisible = visibleItemsWithKeys.filter(({ key }) => !savedKeys[key]);
  const selectedVisible = selectableVisible.filter(({ key }) => Boolean(selectedKeys[key]));
  const allVisibleSelected =
    selectableVisible.length > 0 && selectedVisible.length === selectableVisible.length;

  const clearSelection = () => setSelectedKeys({});

  const toggleSelectKey = (key: string) => {
    setSelectedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleSelectKeys = (keys: string[], select: boolean) => {
    setSelectedKeys((prev) => {
      const next = { ...prev };
      keys.forEach((k) => {
        if (select) next[k] = true;
        else delete next[k];
      });
      return next;
    });
  };

  const handleConfirmSave = async (options: SpyConfirmSaveOptions) => {
    if (!confirmSaveTarget) return;
    const { item, key } = confirmSaveTarget;
    setSavingKey(key);
    try {
      await apiRequest("/api/spy/ads", {
        method: "POST",
        body: JSON.stringify(buildSaveAdPayload(item, options)),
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
          body: JSON.stringify(buildSaveAdPayload(item, options)),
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

  return {
    confirmSaveTarget,
    setConfirmSaveTarget,
    savingKey,
    savedKeys,
    selectedKeys,
    selectableVisible,
    selectedVisible,
    allVisibleSelected,
    batchModalOpen,
    setBatchModalOpen,
    batchSaving,
    batchProgress,
    clearSelection,
    toggleSelectKey,
    toggleSelectKeys,
    handleConfirmSave,
    handleConfirmBatchSave,
  };
}
