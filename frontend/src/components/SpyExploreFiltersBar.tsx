import React from "react";
import { Loader2, Search } from "lucide-react";

import {
  SpyLanguage,
  SpyMediaType,
  SpyOfferCategory,
  SpyProvider,
} from "../lib/spyExplorePrefs";
import { SpyCollectionItem } from "./SpyAdCard";

interface SpyExploreFiltersBarProps {
  query: string;
  country: string;
  language: SpyLanguage;
  offerCategory: SpyOfferCategory;
  mediaType: SpyMediaType;
  provider: SpyProvider;
  minDaysMode: string;
  customMinDays: string;
  effectiveMinDays: number;
  targetCollectionId: string;
  collections: SpyCollectionItem[];
  searching: boolean;
  onQueryChange: (value: string) => void;
  onCountryChange: (value: string) => void;
  onLanguageChange: (value: SpyLanguage) => void;
  onOfferCategoryChange: (value: SpyOfferCategory) => void;
  onMediaTypeChange: (value: SpyMediaType) => void;
  onProviderChange: (value: SpyProvider) => void;
  onMinDaysModeChange: (value: string) => void;
  onCustomMinDaysChange: (value: string) => void;
  onTargetCollectionIdChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const SpyExploreFiltersBar: React.FC<SpyExploreFiltersBarProps> = ({
  query,
  country,
  language,
  offerCategory,
  mediaType,
  provider,
  minDaysMode,
  customMinDays,
  effectiveMinDays,
  targetCollectionId,
  collections,
  searching,
  onQueryChange,
  onCountryChange,
  onLanguageChange,
  onOfferCategoryChange,
  onMediaTypeChange,
  onProviderChange,
  onMinDaysModeChange,
  onCustomMinDaysChange,
  onTargetCollectionIdChange,
  onSubmit,
}) => (
  <form
    onSubmit={onSubmit}
    autoComplete="off"
    className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-sm space-y-3"
  >
    <div className="flex flex-wrap items-center gap-2.5">
      <div className="relative flex-1 min-w-[220px]">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          name="spy_explore_theme"
          autoComplete="off"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Digite o tema ou concorrente (ex.: mapa astral, astrologia, signos)..."
          className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-800 outline-none focus:border-blue-500"
        />
      </div>

      <button
        type="submit"
        disabled={searching}
        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-60 cursor-pointer"
      >
        {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
        Buscar Anúncios
      </button>
    </div>

    <div className="flex flex-wrap items-center gap-2.5 text-xs">
      <select
        aria-label="País da busca"
        value={country}
        onChange={(e) => onCountryChange(e.target.value)}
        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700"
      >
        <option value="BR">País: Brasil (BR)</option>
        <option value="US">Estados Unidos (US)</option>
        <option value="PT">Portugal (PT)</option>
        <option value="ES">Espanha (ES)</option>
        <option value="ALL">Todos</option>
      </select>

      <select
        aria-label="Idioma dos anúncios"
        value={language}
        onChange={(e) => onLanguageChange(e.target.value as SpyLanguage)}
        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700"
      >
        <option value="pt">Idioma: Português (PT)</option>
        <option value="all">Idioma: Todos</option>
        <option value="es">Espanhol (ES)</option>
        <option value="en">Inglês (EN)</option>
      </select>

      <select
        aria-label="Tipo de oferta"
        value={offerCategory}
        onChange={(e) => onOfferCategoryChange(e.target.value as SpyOfferCategory)}
        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700"
      >
        <option value="all">Oferta: Todas</option>
        <option value="infoproduto">Só Infoproduto</option>
        <option value="ecommerce">Só E-commerce / Loja</option>
        <option value="app">Só Aplicativo (App)</option>
        <option value="instagram">Só Instagram / Perfil</option>
        <option value="whatsapp">Só WhatsApp / Direct</option>
      </select>

      <select
        aria-label="Tipo de mídia na busca"
        value={mediaType}
        onChange={(e) => onMediaTypeChange(e.target.value as SpyMediaType)}
        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700"
      >
        <option value="all">Mídia: Todas</option>
        <option value="video">Somente Vídeos</option>
        <option value="image">Somente Imagens</option>
      </select>

      <select
        aria-label="Motor de busca"
        value={provider}
        onChange={(e) => onProviderChange(e.target.value as SpyProvider)}
        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700"
      >
        <option value="auto">Motor: Automático (com fallback)</option>
        <option value="direct">Modo Direto (sem API)</option>
        <option value="apify">Apify</option>
        <option value="searchapi">SearchApi.io</option>
      </select>

      <div className="inline-flex items-center gap-1.5">
        <select
          aria-label="Mínimo de dias escalando"
          value={minDaysMode}
          onChange={(e) => onMinDaysModeChange(e.target.value)}
          className={`rounded-lg border px-2.5 py-1.5 font-medium transition-colors ${
            effectiveMinDays > 0
              ? "bg-emerald-50 border-emerald-300 text-emerald-700"
              : "bg-white border-slate-200 text-slate-700"
          }`}
        >
          <option value="0">Escala: Qualquer tempo</option>
          <option value="3">Escalando: 3+ dias</option>
          <option value="7">Escalando: 7+ dias (1 semana)</option>
          <option value="10">Escalando: 10+ dias</option>
          <option value="15">Escalando: 15+ dias</option>
          <option value="30">Escalando: 30+ dias (1 mês)</option>
          <option value="60">Escalando: 60+ dias</option>
          <option value="custom">Personalizado (dias)...</option>
        </select>

        {minDaysMode === "custom" && (
          <div className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50/70 px-2 py-1">
            <input
              type="number"
              aria-label="Dias personalizados para escalando"
              min={1}
              max={3650}
              value={customMinDays}
              onChange={(e) => onCustomMinDaysChange(e.target.value)}
              className="w-14 bg-white rounded border border-emerald-200 px-1.5 py-0.5 text-xs text-slate-800 text-center outline-none focus:border-emerald-500"
            />
            <span className="text-[11px] font-medium text-emerald-800">dias+</span>
          </div>
        )}
      </div>

      {collections.length > 0 && (
        <select
          aria-label="Pasta destino ao salvar"
          value={targetCollectionId}
          onChange={(e) => onTargetCollectionIdChange(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700 ml-auto"
        >
          <option value="">Salvar em: Sem pasta</option>
          {collections.map((c) => (
            <option key={c.id} value={String(c.id)}>
              Salvar em: {c.name}
            </option>
          ))}
        </select>
      )}
    </div>
  </form>
);
