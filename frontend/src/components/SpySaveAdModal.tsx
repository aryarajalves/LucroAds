import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, X } from "lucide-react";

import { SpyCollectionItem } from "./SpyAdCard";

export interface SpySaveAdFormPayload {
  collection_id: number | null;
  page_name: string;
  ad_library_url: string;
  media_type: "video" | "image";
  original_media_url: string;
  destination_url: string;
  headline: string;
  ad_copy: string;
  started_at: string | null;
  variations_count: number;
  notes: string;
  tags: string[];
  download_media: boolean;
}

interface SpySaveAdModalProps {
  isOpen: boolean;
  saving: boolean;
  collections: SpyCollectionItem[];
  defaultCollectionId: number | null;
  onClose: () => void;
  onSubmit: (payload: SpySaveAdFormPayload) => void;
}

export const SpySaveAdModal: React.FC<SpySaveAdModalProps> = ({
  isOpen,
  saving,
  collections,
  defaultCollectionId,
  onClose,
  onSubmit,
}) => {
  const [pageName, setPageName] = useState("");
  const [collectionId, setCollectionId] = useState<string>(defaultCollectionId ? String(defaultCollectionId) : "");
  const [adLibraryUrl, setAdLibraryUrl] = useState("");
  const [mediaType, setMediaType] = useState<"video" | "image">("video");
  const [mediaUrl, setMediaUrl] = useState("");
  const [destinationUrl, setDestinationUrl] = useState("");
  const [headline, setHeadline] = useState("");
  const [adCopy, setAdCopy] = useState("");
  const [startedAt, setStartedAt] = useState("");
  const [variationsCount, setVariationsCount] = useState("1");
  const [tagsRaw, setTagsRaw] = useState("");
  const [notes, setNotes] = useState("");
  const [downloadMedia, setDownloadMedia] = useState(true);

  useEffect(() => {
    if (!isOpen) return;
    setPageName("");
    setCollectionId(defaultCollectionId ? String(defaultCollectionId) : "");
    setAdLibraryUrl("");
    setMediaType("video");
    setMediaUrl("");
    setDestinationUrl("");
    setHeadline("");
    setAdCopy("");
    setStartedAt("");
    setVariationsCount("1");
    setTagsRaw("");
    setNotes("");
    setDownloadMedia(true);
  }, [isOpen, defaultCollectionId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, saving, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pageName.trim()) return;
    const tags = tagsRaw
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 12);
    onSubmit({
      collection_id: collectionId ? Number(collectionId) : null,
      page_name: pageName.trim(),
      ad_library_url: adLibraryUrl.trim(),
      media_type: mediaType,
      original_media_url: mediaUrl.trim(),
      destination_url: destinationUrl.trim(),
      headline: headline.trim(),
      ad_copy: adCopy.trim(),
      started_at: startedAt || null,
      variations_count: Math.max(1, Number(variationsCount) || 1),
      notes: notes.trim(),
      tags,
      download_media: downloadMedia,
    });
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9000] flex items-center justify-center bg-slate-900/60 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="spy-save-ad-title"
    >
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 id="spy-save-ad-title" className="text-base font-semibold text-slate-900">
              Salvar anúncio na coleção
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              O LucroAds classifica automaticamente o Termômetro de Escala, o Tipo de Funil e protege a mídia no Backblaze B2.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Fechar"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} autoComplete="off" className="p-6 overflow-y-auto space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="spy-page-name" className="block text-xs font-medium text-slate-700 mb-1">
                Nome da Página / Anunciante *
              </label>
              <input
                id="spy-page-name"
                name="spy_advertiser_label"
                type="text"
                required
                autoComplete="off"
                value={pageName}
                onChange={(e) => setPageName(e.target.value)}
                placeholder="Ex.: Portal Astrológico"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label htmlFor="spy-collection-select" className="block text-xs font-medium text-slate-700 mb-1">
                Pasta da Coleção
              </label>
              <select
                id="spy-collection-select"
                value={collectionId}
                onChange={(e) => setCollectionId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 bg-white outline-none focus:border-blue-500"
              >
                <option value="">Sem pasta</option>
                {collections.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="spy-library-url" className="block text-xs font-medium text-slate-700 mb-1">
                Link da Biblioteca da Meta
              </label>
              <input
                id="spy-library-url"
                name="spy_library_link"
                type="url"
                autoComplete="off"
                value={adLibraryUrl}
                onChange={(e) => setAdLibraryUrl(e.target.value)}
                placeholder="https://www.facebook.com/ads/library/?id=..."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label htmlFor="spy-dest-url" className="block text-xs font-medium text-slate-700 mb-1">
                Link de Destino (Quiz / VSL / Checkout)
              </label>
              <input
                id="spy-dest-url"
                name="spy_funnel_link"
                type="url"
                autoComplete="off"
                value={destinationUrl}
                onChange={(e) => setDestinationUrl(e.target.value)}
                placeholder="https://quiz.concorrente.com/..."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label htmlFor="spy-media-type" className="block text-xs font-medium text-slate-700 mb-1">
                Tipo de Mídia
              </label>
              <select
                id="spy-media-type"
                value={mediaType}
                onChange={(e) => setMediaType(e.target.value as "video" | "image")}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 bg-white outline-none focus:border-blue-500"
              >
                <option value="video">Vídeo</option>
                <option value="image">Imagem</option>
              </select>
            </div>

            <div>
              <label htmlFor="spy-started-at" className="block text-xs font-medium text-slate-700 mb-1">
                Início da Veiculação
              </label>
              <input
                id="spy-started-at"
                type="date"
                value={startedAt}
                onChange={(e) => setStartedAt(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label htmlFor="spy-variations" className="block text-xs font-medium text-slate-700 mb-1">
                Anúncios Ativos (cópias)
              </label>
              <input
                id="spy-variations"
                type="number"
                min={1}
                max={5000}
                value={variationsCount}
                onChange={(e) => setVariationsCount(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <label htmlFor="spy-media-url" className="block text-xs font-medium text-slate-700 mb-1">
              URL direta do Vídeo / Imagem (opcional — para salvar no Backblaze B2)
            </label>
            <input
              id="spy-media-url"
              name="spy_media_direct_link"
              type="url"
              autoComplete="off"
              value={mediaUrl}
              onChange={(e) => setMediaUrl(e.target.value)}
              placeholder="https://.../criativo.mp4"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
            />
            <label className="mt-1.5 inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={downloadMedia}
                onChange={(e) => setDownloadMedia(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              Fazer cópia automática no Backblaze B2 (ou fallback local) para o vídeo nunca expirar
            </label>
          </div>

          <div>
            <label htmlFor="spy-headline" className="block text-xs font-medium text-slate-700 mb-1">
              Título / Gancho principal
            </label>
            <input
              id="spy-headline"
              name="spy_ad_headline"
              type="text"
              autoComplete="off"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="Ex.: Descubra o que o seu mapa astral esconde"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label htmlFor="spy-copy" className="block text-xs font-medium text-slate-700 mb-1">
              Copy do Anúncio
            </label>
            <textarea
              id="spy-copy"
              rows={3}
              value={adCopy}
              onChange={(e) => setAdCopy(e.target.value)}
              placeholder="Cole o texto principal do anúncio aqui..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500 resize-y"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="spy-tags" className="block text-xs font-medium text-slate-700 mb-1">
                Tags (separadas por vírgula)
              </label>
              <input
                id="spy-tags"
                name="spy_tags_csv"
                type="text"
                autoComplete="off"
                value={tagsRaw}
                onChange={(e) => setTagsRaw(e.target.value)}
                placeholder="gancho forte, ugc, quiz"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label htmlFor="spy-notes" className="block text-xs font-medium text-slate-700 mb-1">
                Suas Anotações
              </label>
              <input
                id="spy-notes"
                name="spy_personal_notes"
                type="text"
                autoComplete="off"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex.: Testar esse gancho nos 3 primeiros segundos"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100">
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
              disabled={saving || !pageName.trim()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-sm font-medium text-white disabled:opacity-50 cursor-pointer"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Salvar na Coleção
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
