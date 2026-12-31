import React, { useState } from "react";
import { Flame, FolderPlus, LayoutGrid, Loader2, Radar, Search, Trash2, Users } from "lucide-react";

import { PaginatedResponse } from "../types/api";
import { SpyCollectionItem, SpySavedAdItem } from "./SpyAdCard";
import { SpyCollectionGroupedList } from "./SpyCollectionGroupedList";

export interface SpyAdsResponse extends PaginatedResponse<SpySavedAdItem> {
  summary: {
    total_saved: number;
    scaling_count: number;
    b2_configured: boolean;
  };
}

interface SpyCollectionTabProps {
  collections: SpyCollectionItem[];
  selectedCollectionId: number | null;
  adsData: SpyAdsResponse | null;
  loading: boolean;
  search: string;
  scaleFilter: string;
  funnelFilter: string;
  mediaFilter: string;
  page: number;
  onSelectCollection: (id: number | null) => void;
  onOpenNewCollection: () => void;
  onDeleteCollection: (col: SpyCollectionItem) => void;
  onDeleteAd: (ad: SpySavedAdItem) => void;
  onAnalyzeAd: (ad: SpySavedAdItem) => void;
  onInspectFunnel: (ad: SpySavedAdItem) => void;
  onTranscribeAd: (ad: SpySavedAdItem) => void;
  onSearchChange: (v: string) => void;
  onScaleFilterChange: (v: string) => void;
  onFunnelFilterChange: (v: string) => void;
  onMediaFilterChange: (v: string) => void;
  onPageChange: (nextPage: number) => void;
}

export const SpyCollectionTab: React.FC<SpyCollectionTabProps> = ({
  collections,
  selectedCollectionId,
  adsData,
  loading,
  search,
  scaleFilter,
  funnelFilter,
  mediaFilter,
  page,
  onSelectCollection,
  onOpenNewCollection,
  onDeleteCollection,
  onDeleteAd,
  onAnalyzeAd,
  onInspectFunnel,
  onTranscribeAd,
  onSearchChange,
  onScaleFilterChange,
  onFunnelFilterChange,
  onMediaFilterChange,
  onPageChange,
}) => {
  const [groupByAdvertiser, setGroupByAdvertiser] = useState(true);

  return (
    <div className="space-y-4">
      {/* Pastas da Coleção */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => onSelectCollection(null)}
          className={`px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
            selectedCollectionId === null
              ? "bg-blue-600 text-white border-blue-600"
              : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
          }`}
        >
          Todos ({adsData?.summary.total_saved ?? 0})
        </button>

        {collections.map((col) => {
          const active = selectedCollectionId === col.id;
          return (
            <div
              key={col.id}
              className={`inline-flex items-center rounded-full border text-xs font-medium transition-colors whitespace-nowrap ${
                active
                  ? "bg-blue-600 text-white border-blue-600"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectCollection(col.id)}
                className="pl-3.5 pr-2 py-1.5 cursor-pointer"
              >
                {col.name} ({col.ads_count})
              </button>
              <button
                type="button"
                onClick={() => onDeleteCollection(col)}
                title={`Excluir pasta "${col.name}"`}
                aria-label={`Excluir pasta ${col.name}`}
                className={`pr-2.5 py-1.5 cursor-pointer ${
                  active ? "text-blue-100 hover:text-white" : "text-slate-400 hover:text-red-600"
                }`}
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          );
        })}

        <button
          type="button"
          onClick={onOpenNewCollection}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-dashed border-slate-300 text-xs font-medium text-slate-600 hover:border-blue-400 hover:text-blue-600 whitespace-nowrap cursor-pointer"
        >
          <FolderPlus className="w-3.5 h-3.5" />
          Nova pasta
        </button>
      </div>

      {/* Barra de Filtros Clean */}
      <div className="bg-white rounded-xl border border-slate-200/80 p-3.5 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Buscar por anunciante, copy, gancho ou anotação..."
            autoComplete="off"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs sm:text-sm text-slate-700 outline-none focus:border-blue-500"
          />
        </div>

        <select
          aria-label="Filtrar por Termômetro de Escala"
          value={scaleFilter}
          onChange={(e) => onScaleFilterChange(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 outline-none focus:border-blue-500"
        >
          <option value="all">Escala: Todos</option>
          <option value="scaling">Escalando (15d+ / 5x+)</option>
          <option value="validating">Validando (7–14d)</option>
          <option value="testing">Em Teste (&lt; 7d)</option>
        </select>

        <select
          aria-label="Filtrar por Tipo de Funil"
          value={funnelFilter}
          onChange={(e) => onFunnelFilterChange(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 outline-none focus:border-blue-500"
        >
          <option value="all">Funil: Todos</option>
          <option value="quiz">Quiz</option>
          <option value="vsl">VSL / PV</option>
          <option value="checkout">Checkout</option>
          <option value="whatsapp">WhatsApp</option>
        </select>

        <select
          aria-label="Filtrar por Tipo de Mídia"
          value={mediaFilter}
          onChange={(e) => onMediaFilterChange(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 outline-none focus:border-blue-500"
        >
          <option value="all">Mídia: Todas</option>
          <option value="video">Somente Vídeos</option>
          <option value="image">Somente Imagens</option>
        </select>

        {adsData && adsData.summary.scaling_count > 0 && (
          <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-semibold">
            <Flame className="w-3.5 h-3.5" />
            {adsData.summary.scaling_count} escalando
          </span>
        )}

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 ml-auto">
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
      </div>

      {/* Grid de Anúncios */}
      {loading ? (
        <div className="bg-white rounded-xl border border-slate-200/80 py-16 text-center text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin inline mr-2" />
          Carregando coleção...
        </div>
      ) : !adsData || adsData.items.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200/80 py-14 px-6 text-center">
          <Radar className="w-9 h-9 text-slate-300 mx-auto mb-2.5" />
          <p className="text-sm font-medium text-slate-700">
            Nenhum anúncio salvo ainda para esses filtros.
          </p>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Use a aba <strong>Explorar</strong> para buscar anúncios ativos ou clique em{" "}
            <strong>Salvar Anúncio</strong> para guardar seu primeiro criativo com backup de mídia.
          </p>
        </div>
      ) : (
        <>
          <SpyCollectionGroupedList
            items={adsData.items}
            groupByAdvertiser={groupByAdvertiser}
            onDeleteAd={onDeleteAd}
            onAnalyzeAd={onAnalyzeAd}
            onInspectFunnel={onInspectFunnel}
            onTranscribeAd={onTranscribeAd}
          />

          {adsData.total_pages > 1 && (
            <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
              <span>
                Página {adsData.page} de {adsData.total_pages} ({adsData.total} anúncios)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => onPageChange(Math.max(1, page - 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  Anterior
                </button>
                <button
                  type="button"
                  disabled={page >= adsData.total_pages}
                  onClick={() => onPageChange(page + 1)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  Próxima
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
