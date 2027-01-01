import React from "react";
import {
  BookmarkPlus,
  Check,
  ExternalLink,
  Globe,
  Image as ImageIcon,
  Layers,
  Loader2,
  Video,
} from "lucide-react";

import { getStoredToken } from "../lib/api";

export interface SpySearchResultItem {
  external_ad_id: string | null;
  source_provider: "direct" | "apify" | "searchapi" | string;
  page_name: string;
  page_id?: string | null;
  page_url: string | null;
  instagram_url?: string | null;
  ad_library_url: string | null;
  media_type: "video" | "image" | "unknown" | string;
  original_media_url: string | null;
  thumbnail_url: string | null;
  ad_copy: string | null;
  headline: string | null;
  cta_text: string | null;
  destination_url: string | null;
  funnel_type: string;
  offer_category?: string;
  detected_language?: string;
  started_at: string | null;
  active_days: number;
  variations_count: number;
  scale_status: string;
}

const SCALE_BADGE: Record<string, { label: string; cls: string }> = {
  scaling: { label: "Escalando", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  validating: { label: "Validando", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  testing: { label: "Em Teste", cls: "bg-slate-100 text-slate-600 border-slate-200" },
};

const OFFER_BADGE: Record<string, { label: string; cls: string }> = {
  infoproduto: { label: "Infoproduto", cls: "bg-purple-50 text-purple-700 border-purple-200" },
  ecommerce: { label: "E-commerce", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  app: { label: "Aplicativo", cls: "bg-sky-50 text-sky-700 border-sky-200" },
  instagram: { label: "Instagram", cls: "bg-pink-50 text-pink-700 border-pink-200" },
  whatsapp: { label: "WhatsApp", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  outro: { label: "Outro", cls: "bg-slate-100 text-slate-600 border-slate-200" },
};

const FUNNEL_LABEL: Record<string, string> = {
  quiz: "Quiz",
  vsl: "VSL / PV",
  checkout: "Checkout",
  whatsapp: "WhatsApp",
  other: "Outro",
};

function buildVideoProxyUrl(rawUrl: string | null): string | null {
  if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return null;
  const token = getStoredToken();
  if (!token) return rawUrl;
  return `/api/spy/media-proxy?url=${encodeURIComponent(rawUrl)}&token=${encodeURIComponent(token)}`;
}

interface SpyExploreResultCardProps {
  item: SpySearchResultItem;
  isSaved: boolean;
  isSaving: boolean;
  isSelected?: boolean;
  onToggleSelect?: () => void;
  onQuickSave: () => void;
}

export const SpyExploreResultCard: React.FC<SpyExploreResultCardProps> = ({
  item,
  isSaved,
  isSaving,
  isSelected = false,
  onToggleSelect,
  onQuickSave,
}) => {
  const scaleInfo = SCALE_BADGE[item.scale_status] || SCALE_BADGE.testing;
  const offerInfo = item.offer_category ? OFFER_BADGE[item.offer_category] : null;

  return (
    <article
      className={`bg-white rounded-xl border shadow-sm flex flex-col overflow-hidden transition-colors ${
        isSelected ? "border-blue-500 ring-2 ring-blue-500/20" : "border-slate-200/80"
      }`}
    >
      <div className="px-4 py-3 border-b border-slate-100 flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          {onToggleSelect && (
            <input
              type="checkbox"
              checked={isSelected && !isSaved}
              disabled={isSaved || isSaving}
              onChange={onToggleSelect}
              aria-label={`Selecionar anúncio ${item.headline || item.page_name}`}
              title={isSaved ? "Anúncio já salvo na coleção" : "Selecionar para salvar em lote"}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 disabled:opacity-40 cursor-pointer shrink-0"
            />
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h3 className="text-sm font-semibold text-slate-900 truncate max-w-[175px]">
                {item.page_name}
              </h3>
              <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${scaleInfo.cls}`}>
                {scaleInfo.label}
              </span>
              {offerInfo && (
                <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${offerInfo.cls}`}>
                  {offerInfo.label}
                </span>
              )}
            </div>
            <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
              <span>{item.active_days}d rodando</span>
              <span>•</span>
              <span className="inline-flex items-center gap-0.5">
                <Layers className="w-3 h-3" /> {item.variations_count}x
              </span>
              <span>•</span>
              <span className="text-blue-700 font-medium">
                {FUNNEL_LABEL[item.funnel_type] || "Outro"}
              </span>
            </div>
          </div>
        </div>
        <span className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 shrink-0">
          {item.source_provider}
        </span>
      </div>

      <div className="bg-slate-950 aspect-video flex items-center justify-center overflow-hidden">
        {item.original_media_url && item.media_type === "video" ? (
          <video
            src={buildVideoProxyUrl(item.original_media_url) || undefined}
            poster={item.thumbnail_url || undefined}
            controls
            playsInline
            preload="none"
            className="w-full h-full object-contain"
          />
        ) : item.original_media_url && item.media_type === "image" ? (
          <img
            src={item.original_media_url}
            alt={item.headline || item.page_name}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="text-slate-400 flex flex-col items-center gap-1 text-xs">
            {item.media_type === "image" ? (
              <ImageIcon className="w-6 h-6 opacity-60" />
            ) : (
              <Video className="w-6 h-6 opacity-60" />
            )}
            <span>Prévia na Biblioteca da Meta</span>
          </div>
        )}
      </div>

      <div className="p-4 flex-1 flex flex-col gap-2">
        {item.headline && (
          <p className="text-xs font-semibold text-slate-800 line-clamp-2">{item.headline}</p>
        )}
        {item.ad_copy && (
          <p className="text-xs text-slate-600 line-clamp-4 whitespace-pre-line">{item.ad_copy}</p>
        )}
      </div>

      <div className="px-4 py-2.5 bg-slate-50/70 border-t border-slate-100 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 text-xs">
          {item.ad_library_url && (
            <a
              href={item.ad_library_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-blue-600 hover:underline"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Meta
            </a>
          )}
          {item.destination_url && (
            <a
              href={item.destination_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-slate-600 hover:underline"
            >
              <Globe className="w-3.5 h-3.5" /> Funil
            </a>
          )}
        </div>

        <button
          type="button"
          disabled={isSaving || isSaved}
          onClick={onQuickSave}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
            isSaved
              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
              : "bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60"
          }`}
        >
          {isSaving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : isSaved ? (
            <Check className="w-3.5 h-3.5" />
          ) : (
            <BookmarkPlus className="w-3.5 h-3.5" />
          )}
          {isSaved ? "Salvo" : "Salvar na Coleção"}
        </button>
      </div>
    </article>
  );
};
