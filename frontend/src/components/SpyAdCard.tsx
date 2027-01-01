import React, { useEffect, useState } from "react";
import {
  Cloud,
  ExternalLink,
  Flame,
  Folder,
  GitBranch,
  Globe,
  HardDrive,
  Image as ImageIcon,
  Layers,
  Loader2,
  Mic,
  Play,
  Sparkles,
  Trash2,
  Video,
} from "lucide-react";

import { getStoredToken } from "../lib/api";
import type { SpyFunnelMapData } from "./SpyFunnelMindMap";
import { useToast } from "./ToastProvider";

export interface SpyCollectionItem {
  id: number;
  name: string;
  description: string | null;
  color: string;
  ads_count: number;
  created_at: string | null;
}

export interface SpyAiAnalysisData {
  hook: string;
  pain_or_desire: string;
  mechanism: string;
  offer_and_cta: string;
  strengths: string[];
  adaptation_ideas: string[];
  provider?: string;
  model?: string;
  analyzed_at?: string;
}

export interface SpyFunnelSnapshotData {
  original_url?: string | null;
  final_url?: string | null;
  redirect_chain?: string[];
  http_status?: number | null;
  title?: string | null;
  meta_description?: string | null;
  headings?: string[];
  text_excerpt?: string | null;
  checkout_links?: string[];
  detected_prices?: string[];
  detected_tools?: string[];
  custom_steps?: { label: string; url?: string | null; notes?: string | null }[];
  funnel_map?: SpyFunnelMapData | null;
  captured_at?: string | null;
}

export interface SpyTranscriptSection {
  stage: string;
  text: string;
  notes?: string;
}

export interface SpyTranscriptData {
  full_transcript: string;
  detected_language?: string;
  script_sections: SpyTranscriptSection[];
  full_script_markdown: string;
  transcription_model?: string;
  script_model?: string;
  transcribed_at?: string;
}

export interface SpySavedAdItem {
  id: number;
  collection_id: number | null;
  collection_name: string | null;
  external_ad_id: string | null;
  source_provider: string;
  page_name: string;
  page_url: string | null;
  ad_library_url: string | null;
  media_type: "video" | "image" | "unknown" | string;
  original_media_url: string | null;
  storage_backend: "b2" | "local" | "none" | string;
  has_stored_media: boolean;
  stored_media_endpoint: string | null;
  thumbnail_url: string | null;
  ad_copy: string | null;
  headline: string | null;
  cta_text: string | null;
  destination_url: string | null;
  funnel_type: "quiz" | "vsl" | "checkout" | "whatsapp" | "other" | string;
  started_at: string | null;
  active_days: number;
  variations_count: number;
  scale_status: "scaling" | "validating" | "testing" | string;
  notes: string | null;
  tags: string[];
  has_ai_analysis?: boolean;
  ai_analysis?: SpyAiAnalysisData | null;
  has_funnel_snapshot?: boolean;
  funnel_snapshot?: SpyFunnelSnapshotData | null;
  has_transcript?: boolean;
  transcript?: SpyTranscriptData | null;
  created_at: string | null;
}

const SCALE_BADGE: Record<string, { label: string; cls: string }> = {
  scaling: { label: "Escalando", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  validating: { label: "Validando", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  testing: { label: "Em Teste", cls: "bg-slate-100 text-slate-600 border-slate-200" },
};

const FUNNEL_LABEL: Record<string, string> = {
  quiz: "Quiz",
  vsl: "VSL / PV",
  checkout: "Checkout",
  whatsapp: "WhatsApp",
  other: "Outro",
};

function isSafeHttpUrl(url?: string | null): boolean {
  if (!url) return false;
  return /^https?:\/\//i.test(url.trim());
}

interface SpyAdCardProps {
  ad: SpySavedAdItem;
  onDelete: (ad: SpySavedAdItem) => void;
  onAnalyze?: (ad: SpySavedAdItem) => void;
  onInspectFunnel?: (ad: SpySavedAdItem) => void;
  onTranscribe?: (ad: SpySavedAdItem) => void;
}

export const SpyAdCard: React.FC<SpyAdCardProps> = ({
  ad,
  onDelete,
  onAnalyze,
  onInspectFunnel,
  onTranscribe,
}) => {
  const { showToast } = useToast();
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [videoActivated, setVideoActivated] = useState(false);
  const [loadingMedia, setLoadingMedia] = useState(false);

  const isVideo = ad.media_type === "video";
  const shouldFetchStoredMedia =
    Boolean(ad.has_stored_media && ad.stored_media_endpoint) && (!isVideo || videoActivated);

  useEffect(() => {
    if (!shouldFetchStoredMedia || !ad.stored_media_endpoint) {
      if (!ad.has_stored_media || !ad.stored_media_endpoint) {
        setBlobUrl(null);
      }
      return;
    }
    let active = true;
    let createdUrl: string | null = null;
    const controller = new AbortController();
    const token = getStoredToken();
    setLoadingMedia(true);

    fetch(ad.stored_media_endpoint, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.blob();
      })
      .then((blob) => {
        if (!active || !blob) return;
        createdUrl = URL.createObjectURL(blob);
        setBlobUrl(createdUrl);
      })
      .catch((err: unknown) => {
        if (!active || (err instanceof DOMException && err.name === "AbortError")) return;
        if (isVideo) {
          showToast("Não foi possível carregar o vídeo salvo.", "error");
          setVideoActivated(false);
        }
      })
      .finally(() => {
        if (active) setLoadingMedia(false);
      });

    return () => {
      active = false;
      controller.abort();
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [shouldFetchStoredMedia, ad.has_stored_media, ad.stored_media_endpoint, isVideo, showToast]);

  const scaleInfo = SCALE_BADGE[ad.scale_status] || SCALE_BADGE.testing;
  const funnelLabel = FUNNEL_LABEL[ad.funnel_type] || "Outro";
  const token = getStoredToken();
  const hasStoredVideo = Boolean(ad.has_stored_media && ad.stored_media_endpoint);
  const proxiedOriginal =
    isSafeHttpUrl(ad.original_media_url) && isVideo && token
      ? `/api/spy/media-proxy?url=${encodeURIComponent(ad.original_media_url!)}&token=${encodeURIComponent(token)}`
      : isSafeHttpUrl(ad.original_media_url)
      ? ad.original_media_url
      : null;
  const canPlayVideo = isVideo && (hasStoredVideo || Boolean(proxiedOriginal));
  const mediaSrc = blobUrl || (!hasStoredVideo ? proxiedOriginal : null);

  return (
    <article className="bg-white rounded-xl border border-slate-200/80 shadow-sm hover:shadow-md transition-shadow flex flex-col overflow-hidden">
      {/* Cabeçalho do Card */}
      <div className="px-4 py-3 border-b border-slate-100 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <h3 className="text-sm font-semibold text-slate-900 truncate max-w-[180px]" title={ad.page_name}>
              {ad.page_name}
            </h3>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold ${scaleInfo.cls}`}
            >
              {ad.scale_status === "scaling" && <Flame className="w-3 h-3" />}
              {scaleInfo.label}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500 flex-wrap">
            <span>{ad.active_days > 0 ? `${ad.active_days}d rodando` : "Recente"}</span>
            <span>•</span>
            <span className="inline-flex items-center gap-0.5">
              <Layers className="w-3 h-3 text-slate-400" />
              {ad.variations_count}x
            </span>
            <span>•</span>
            <span className="font-medium text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded">
              {funnelLabel}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onDelete(ad)}
          title="Excluir anúncio da coleção"
          aria-label={`Excluir anúncio ${ad.page_name}`}
          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer shrink-0"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {/* Mídia (Vídeo sob demanda / Imagem) */}
      <div className="bg-slate-950 relative aspect-video flex items-center justify-center overflow-hidden">
        {isVideo && canPlayVideo ? (
          videoActivated && mediaSrc ? (
            <video
              src={mediaSrc}
              controls
              autoPlay
              playsInline
              preload="none"
              poster={isSafeHttpUrl(ad.thumbnail_url) ? ad.thumbnail_url! : undefined}
              className="w-full h-full object-contain"
            />
          ) : (
            <button
              type="button"
              disabled={loadingMedia}
              onClick={() => setVideoActivated(true)}
              aria-label={`Assistir vídeo de ${ad.page_name}`}
              className="relative w-full h-full flex items-center justify-center group cursor-pointer disabled:cursor-wait"
            >
              {isSafeHttpUrl(ad.thumbnail_url) && (
                <img
                  src={ad.thumbnail_url!}
                  alt={ad.headline || ad.page_name}
                  className="w-full h-full object-cover opacity-80 group-hover:opacity-95 transition-opacity"
                />
              )}
              <div className="absolute inset-0 bg-slate-950/35 group-hover:bg-slate-950/20 transition-colors flex flex-col items-center justify-center gap-2 text-white">
                <span className="w-12 h-12 rounded-full bg-white/95 text-slate-900 shadow-lg flex items-center justify-center group-hover:scale-105 transition-transform">
                  {loadingMedia ? (
                    <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                  ) : (
                    <Play className="w-5 h-5 fill-slate-900 ml-0.5" />
                  )}
                </span>
                <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-slate-900/75 backdrop-blur-sm">
                  {loadingMedia ? "Carregando vídeo..." : "Assistir vídeo"}
                </span>
              </div>
            </button>
          )
        ) : mediaSrc && ad.media_type === "image" ? (
          <img
            src={mediaSrc}
            alt={ad.headline || ad.page_name}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="flex flex-col items-center justify-center text-slate-400 gap-1.5 p-4 text-center">
            {ad.media_type === "image" ? (
              <ImageIcon className="w-7 h-7 opacity-60" />
            ) : (
              <Video className="w-7 h-7 opacity-60" />
            )}
            <span className="text-xs">Sem mídia anexada</span>
          </div>
        )}

        {ad.storage_backend !== "none" && (
          <span
            title={
              ad.storage_backend === "b2"
                ? "Mídia salva com segurança no Backblaze B2"
                : "Mídia salva no armazenamento local (fallback)"
            }
            className="absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-900/80 text-white text-[10px] font-medium backdrop-blur-sm"
          >
            {ad.storage_backend === "b2" ? (
              <Cloud className="w-3 h-3 text-emerald-400" />
            ) : (
              <HardDrive className="w-3 h-3 text-amber-300" />
            )}
            {ad.storage_backend === "b2" ? "Backblaze B2" : "Local"}
          </span>
        )}
      </div>

      {/* Copy, Pasta, Tags e Notas */}
      <div className="p-4 flex-1 flex flex-col gap-2.5">
        {ad.headline && (
          <p className="text-xs font-semibold text-slate-800 line-clamp-2">{ad.headline}</p>
        )}
        {ad.ad_copy && (
          <p className="text-xs text-slate-600 whitespace-pre-line line-clamp-4 leading-relaxed">
            {ad.ad_copy}
          </p>
        )}

        {ad.notes && (
          <div className="rounded-lg bg-amber-50/70 border border-amber-100 px-2.5 py-2 text-[11px] text-amber-900">
            <span className="font-semibold">Nota:</span> {ad.notes}
          </div>
        )}

        <div className="mt-auto pt-2 flex items-center flex-wrap gap-1.5">
          {ad.collection_name && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-medium">
              <Folder className="w-3 h-3 text-slate-500" />
              {ad.collection_name}
            </span>
          )}
          {ad.tags.map((tag) => (
            <span
              key={tag}
              className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-[10px] font-medium"
            >
              #{tag}
            </span>
          ))}
        </div>
      </div>

      {/* Rodapé com links externos seguros, Raio-X do Funil e botão Interpretar IA */}
      <div className="px-4 py-2.5 bg-slate-50/70 border-t border-slate-100 flex items-center justify-between gap-2 text-xs flex-wrap">
        <div className="flex items-center gap-3">
          {isSafeHttpUrl(ad.ad_library_url) && (
            <a
              href={ad.ad_library_url!}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 font-medium"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Meta
            </a>
          )}
          {isSafeHttpUrl(ad.destination_url) && (
            <a
              href={ad.destination_url!}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium"
            >
              <Globe className="w-3.5 h-3.5" />
              Abrir
            </a>
          )}
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          {onTranscribe && ad.media_type === "video" && (
            <button
              type="button"
              onClick={() => onTranscribe(ad)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                ad.has_transcript
                  ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                  : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200/70"
              }`}
            >
              <Mic className="w-3.5 h-3.5" />
              {ad.has_transcript ? "Ver Roteiro" : "Transcrever"}
            </button>
          )}
          {onInspectFunnel && (
            <button
              type="button"
              onClick={() => onInspectFunnel(ad)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                ad.has_funnel_snapshot
                  ? "bg-blue-100 text-blue-800 hover:bg-blue-200"
                  : "bg-white text-slate-700 hover:bg-slate-100 border border-slate-200"
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" />
              {ad.funnel_snapshot?.funnel_map
                ? "Mapa do Funil"
                : ad.has_funnel_snapshot
                ? "Funil Salvo"
                : "Salvar Funil"}
            </button>
          )}
          {onAnalyze && (
            <button
              type="button"
              onClick={() => onAnalyze(ad)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                ad.has_ai_analysis
                  ? "bg-purple-100 text-purple-800 hover:bg-purple-200"
                  : "bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200/70"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {ad.has_ai_analysis ? "Ver IA" : "Interpretar IA"}
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
