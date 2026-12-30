import React, { useEffect, useState } from "react";
import { AlertCircle, Film, Image as ImageIcon, Loader2 } from "lucide-react";

import { apiRequest, formatBRL } from "../lib/api";
import { MetaAdPreview, MetaRow } from "../types/api";
import { Modal } from "./Modal";

interface MetaAdPreviewModalProps {
  ad: MetaRow | null;
  onClose: () => void;
}

export const MetaAdPreviewModal: React.FC<MetaAdPreviewModalProps> = ({ ad, onClose }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<MetaAdPreview | null>(null);

  useEffect(() => {
    if (!ad) {
      setPreview(null);
      setError(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    setPreview(null);

    apiRequest<MetaAdPreview>(`/api/meta/ads/${ad.id}/preview`)
      .then((data) => {
        if (active) setPreview(data);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Não foi possível carregar o criativo da Meta.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [ad]);

  return (
    <Modal
      isOpen={Boolean(ad)}
      title={ad ? `Criativo: ${ad.name}` : "Criativo do Anúncio"}
      onClose={onClose}
      maxWidthClass="max-w-3xl"
    >
      {ad && (
        <div className="space-y-4">
          {/* Resumo rápido de performance do anúncio */}
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 bg-slate-50 rounded-xl p-3 border border-slate-200/80 text-xs">
            <div>
              <span className="text-slate-400 block">Gastos</span>
              <span className="font-semibold text-slate-800">{formatBRL(ad.spend_cents)}</span>
            </div>
            <div>
              <span className="text-slate-400 block">Vendas</span>
              <span className="font-semibold text-slate-800">{ad.sales_count}</span>
            </div>
            <div>
              <span className="text-slate-400 block">Order Bumps</span>
              <span className="font-semibold text-indigo-700">{ad.order_bump_count ?? 0}</span>
            </div>
            <div>
              <span className="text-slate-400 block">ROAS</span>
              <span className="font-semibold text-slate-800">
                {ad.roas != null ? `${ad.roas.toFixed(2)}x` : "N/A"}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">CTR</span>
              <span className="font-semibold text-slate-800">
                {ad.ctr_percent != null ? `${ad.ctr_percent.toFixed(2).replace(".", ",")}%` : "N/A"}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">CPC</span>
              <span className="font-semibold text-slate-800">
                {ad.cpc_cents != null ? formatBRL(ad.cpc_cents) : "N/A"}
              </span>
            </div>
          </div>

          {loading ? (
            <div className="flex flex-col items-center justify-center py-14 text-slate-400 gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
              <span className="text-sm">Carregando mídia diretamente da Meta...</span>
            </div>
          ) : error ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 flex items-start gap-2.5 text-sm text-red-700">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium">Erro ao carregar prévia do criativo</p>
                <p className="text-xs mt-1 text-red-600">{error}</p>
              </div>
            </div>
          ) : preview ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
              {/* Player de vídeo / imagem (streaming direto da Meta) */}
              <div className="bg-slate-950 rounded-xl overflow-hidden border border-slate-200 flex items-center justify-center min-h-[260px]">
                {preview.video_url ? (
                  <video
                    src={preview.video_url}
                    poster={preview.image_url ?? undefined}
                    controls
                    playsInline
                    className="w-full max-h-[420px] object-contain"
                  />
                ) : preview.preview_iframe_src ? (
                  <iframe
                    src={preview.preview_iframe_src}
                    title={`Preview ${preview.name}`}
                    className="w-full h-[420px] bg-white border-0"
                    sandbox="allow-scripts allow-same-origin allow-popups"
                  />
                ) : preview.image_url ? (
                  <img
                    src={preview.image_url}
                    alt={preview.name}
                    className="w-full max-h-[420px] object-contain"
                  />
                ) : (
                  <div className="p-8 text-center text-slate-400 text-xs space-y-2">
                    <ImageIcon className="w-8 h-8 mx-auto opacity-50" />
                    <p>A Meta não retornou mídia direta para este anúncio.</p>
                  </div>
                )}
              </div>

              {/* Detalhes do criativo */}
              <div className="space-y-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200">
                    {preview.media_type === "video" ? (
                      <>
                        <Film className="w-3.5 h-3.5" />
                        Vídeo{preview.video_length_sec ? ` (${Math.round(preview.video_length_sec)}s)` : ""}
                      </>
                    ) : (
                      <>
                        <ImageIcon className="w-3.5 h-3.5" />
                        Imagem
                      </>
                    )}
                  </span>
                  {preview.cta && (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700">
                      CTA: {preview.cta.replace(/_/g, " ")}
                    </span>
                  )}
                </div>

                {preview.headline && (
                  <div>
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Título
                    </span>
                    <p className="mt-0.5 font-semibold text-slate-800">{preview.headline}</p>
                  </div>
                )}

                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Texto principal (Copy)
                  </span>
                  <div className="mt-1 p-3 rounded-lg bg-slate-50 border border-slate-200/80 text-xs text-slate-700 whitespace-pre-line max-h-56 overflow-y-auto">
                    {preview.primary_text || "Sem texto principal informado pela Meta."}
                  </div>
                </div>

                <p className="text-[11px] text-slate-400">
                  Streaming direto da Meta Ads (nenhum arquivo é salvo no servidor).
                </p>
              </div>
            </div>
          ) : null}

          <div className="pt-2 border-t border-slate-100 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Fechar
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
};
