import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { BookmarkPlus, Folder, GitBranch, HardDrive, Loader2, X } from "lucide-react";

import { SpyCollectionItem } from "./SpyAdCard";
import { SpySearchResultItem } from "./SpyExploreResultCard";

export interface SpyConfirmSaveOptions {
  collectionId: number | null;
  downloadMedia: boolean;
  captureFunnel: boolean;
}

interface SpyConfirmSaveModalProps {
  item: SpySearchResultItem | null;
  batchItems?: SpySearchResultItem[];
  batchProgress?: { done: number; total: number } | null;
  collections: SpyCollectionItem[];
  defaultCollectionId?: string;
  saving: boolean;
  onCancel: () => void;
  onConfirm: (options: SpyConfirmSaveOptions) => void;
}

export const SpyConfirmSaveModal: React.FC<SpyConfirmSaveModalProps> = ({
  item,
  batchItems = [],
  batchProgress = null,
  collections,
  defaultCollectionId = "",
  saving,
  onCancel,
  onConfirm,
}) => {
  const [collectionId, setCollectionId] = useState<string>(defaultCollectionId);
  const [downloadMedia, setDownloadMedia] = useState(true);
  const [captureFunnel, setCaptureFunnel] = useState(true);
  const isBatch = batchItems.length > 0;
  const isOpen = Boolean(item) || isBatch;
  const hasAnyDestUrl = isBatch
    ? batchItems.some((b) => Boolean(b.destination_url))
    : Boolean(item?.destination_url);

  useEffect(() => {
    if (!isOpen) return;
    setCollectionId(defaultCollectionId);
    setDownloadMedia(true);
    setCaptureFunnel(hasAnyDestUrl);
  }, [isOpen, defaultCollectionId, hasAnyDestUrl]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, saving, onCancel]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9000] flex items-center justify-center bg-slate-900/60 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="spy-confirm-save-title"
    >
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 max-w-md w-full overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <BookmarkPlus className="w-4 h-4" />
            </div>
            <div>
              <h3 id="spy-confirm-save-title" className="text-sm font-semibold text-slate-900">
                {isBatch
                  ? `Salvar ${batchItems.length} ${batchItems.length === 1 ? "anúncio" : "anúncios"} na coleção?`
                  : "Salvar anúncio na coleção?"}
              </h3>
              <p className="text-[11px] text-slate-500">
                {isBatch
                  ? "Os criativos serão salvos um por vez em fila para não sobrecarregar o servidor."
                  : "Confirme os detalhes antes de guardar este criativo."}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onCancel}
            aria-label="Fechar"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {isBatch ? (
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-1.5">
              <p className="text-xs font-semibold text-slate-900">
                {batchItems.length} {batchItems.length === 1 ? "criativo selecionado" : "criativos selecionados"}
              </p>
              <p className="text-[11px] text-slate-600">
                Anunciantes:{" "}
                {Array.from(new Set(batchItems.map((b) => b.page_name))).slice(0, 4).join(", ")}
                {new Set(batchItems.map((b) => b.page_name)).size > 4 ? "..." : ""}
              </p>
              {batchProgress && (
                <div className="pt-2 space-y-1">
                  <div className="flex justify-between text-[11px] font-medium text-blue-700">
                    <span>Salvando {batchProgress.done} de {batchProgress.total}...</span>
                    <span>{Math.round((batchProgress.done / Math.max(1, batchProgress.total)) * 100)}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-blue-100 overflow-hidden">
                    <div
                      className="h-full bg-blue-600 transition-all"
                      style={{
                        width: `${Math.round((batchProgress.done / Math.max(1, batchProgress.total)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          ) : (
            item && (
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-900 truncate">{item.page_name}</p>
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600 shrink-0">
                    {item.active_days}d rodando • {item.variations_count}x
                  </span>
                </div>
                {item.headline && (
                  <p className="text-xs font-medium text-slate-700 line-clamp-2">{item.headline}</p>
                )}
                {item.ad_copy && (
                  <p className="text-[11px] text-slate-500 line-clamp-3 whitespace-pre-line">
                    {item.ad_copy}
                  </p>
                )}
              </div>
            )
          )}

          {collections.length > 0 && (
            <div className="space-y-1">
              <label
                htmlFor="spy-confirm-save-folder"
                className="text-xs font-medium text-slate-700 inline-flex items-center gap-1.5"
              >
                <Folder className="w-3.5 h-3.5 text-slate-400" />
                Pasta na Coleção
              </label>
              <select
                id="spy-confirm-save-folder"
                value={collectionId}
                disabled={saving}
                onChange={(e) => setCollectionId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 outline-none focus:border-blue-500"
              >
                <option value="">Sem pasta (Todos)</option>
                {collections.map((col) => (
                  <option key={col.id} value={String(col.id)}>
                    {col.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-2 text-xs text-slate-700">
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={downloadMedia}
                disabled={saving}
                onChange={(e) => setDownloadMedia(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="inline-flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                Fazer backup do vídeo/imagem (Backblaze B2 / Local)
              </span>
            </label>

            {hasAnyDestUrl && (
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={captureFunnel}
                  disabled={saving}
                  onChange={(e) => setCaptureFunnel(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span className="inline-flex items-center gap-1.5">
                  <GitBranch className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  Capturar Raio-X automático do funil (página de destino)
                </span>
              </label>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={onCancel}
            className="px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              onConfirm({
                collectionId: collectionId ? Number(collectionId) : null,
                downloadMedia,
                captureFunnel,
              })
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <BookmarkPlus className="w-3.5 h-3.5" />
            )}
            {saving
              ? batchProgress
                ? `Salvando ${batchProgress.done}/${batchProgress.total}...`
                : "Salvando..."
              : isBatch
              ? `Salvar ${batchItems.length} selecionado(s)`
              : "Confirmar e Salvar"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
