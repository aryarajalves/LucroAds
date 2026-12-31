import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Facebook, Flame, GitBranch, Layers, User } from "lucide-react";

import { SpyAdCard, SpySavedAdItem } from "./SpyAdCard";

interface SavedAdvertiserGroup {
  groupKey: string;
  pageName: string;
  facebookUrl: string | null;
  items: SpySavedAdItem[];
  scalingCount: number;
  maxActiveDays: number;
}

interface SpyCollectionGroupedListProps {
  items: SpySavedAdItem[];
  groupByAdvertiser: boolean;
  onDeleteAd: (ad: SpySavedAdItem) => void;
  onAnalyzeAd: (ad: SpySavedAdItem) => void;
  onInspectFunnel: (ad: SpySavedAdItem) => void;
  onTranscribeAd: (ad: SpySavedAdItem) => void;
}

const AVATAR_COLORS = [
  "bg-blue-600 text-white",
  "bg-purple-600 text-white",
  "bg-emerald-600 text-white",
  "bg-amber-600 text-white",
  "bg-rose-600 text-white",
  "bg-indigo-600 text-white",
];

function getAvatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) % AVATAR_COLORS.length;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

export const SpyCollectionGroupedList: React.FC<SpyCollectionGroupedListProps> = ({
  items,
  groupByAdvertiser,
  onDeleteAd,
  onAnalyzeAd,
  onInspectFunnel,
  onTranscribeAd,
}) => {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const groups = useMemo<SavedAdvertiserGroup[]>(() => {
    const map = new Map<string, SavedAdvertiserGroup>();
    items.forEach((ad) => {
      const displayName = (ad.page_name || "Anunciante sem nome").trim();
      const normKey = displayName.toLowerCase();
      const fbUrl = ad.page_url && /^https?:\/\//i.test(ad.page_url) ? ad.page_url : null;
      const existing = map.get(normKey);
      if (existing) {
        existing.items.push(ad);
        if (!existing.facebookUrl && fbUrl) existing.facebookUrl = fbUrl;
        if (ad.scale_status === "scaling") existing.scalingCount += 1;
        if (ad.active_days > existing.maxActiveDays) existing.maxActiveDays = ad.active_days;
      } else {
        map.set(normKey, {
          groupKey: normKey,
          pageName: displayName,
          facebookUrl: fbUrl,
          items: [ad],
          scalingCount: ad.scale_status === "scaling" ? 1 : 0,
          maxActiveDays: ad.active_days || 0,
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => {
      if (b.items.length !== a.items.length) return b.items.length - a.items.length;
      if (b.maxActiveDays !== a.maxActiveDays) return b.maxActiveDays - a.maxActiveDays;
      return a.pageName.localeCompare(b.pageName);
    });
  }, [items]);

  if (!groupByAdvertiser) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {items.map((ad) => (
          <SpyAdCard
            key={ad.id}
            ad={ad}
            onDelete={onDeleteAd}
            onAnalyze={onAnalyzeAd}
            onInspectFunnel={onInspectFunnel}
            onTranscribe={onTranscribeAd}
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {groups.map((group) => {
        const isCollapsed = Boolean(collapsed[group.groupKey]);
        const initial = group.pageName.charAt(0).toUpperCase() || "?";
        return (
          <section
            key={group.groupKey}
            className="rounded-2xl border border-slate-200/90 bg-slate-50/70 shadow-sm overflow-hidden"
          >
            <div className="px-4 py-3 bg-white border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 shadow-sm ${getAvatarColor(
                    group.pageName
                  )}`}
                >
                  {initial}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-bold text-slate-900 truncate max-w-[260px] sm:max-w-[400px]">
                      {group.pageName}
                    </h3>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-[11px] font-semibold">
                      <Layers className="w-3 h-3" />
                      {group.items.length} {group.items.length === 1 ? "criativo" : "criativos"}
                    </span>
                    {group.scalingCount > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
                        <Flame className="w-3 h-3" />
                        {group.scalingCount} escalando
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5 inline-flex items-center gap-1">
                    <User className="w-3 h-3 text-slate-400" />
                    Anunciante agrupado • maior tempo ativo: {group.maxActiveDays}d
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {(() => {
                  const mapAd =
                    group.items.find((a) => Boolean(a.funnel_snapshot?.funnel_map)) ||
                    group.items[0];
                  const hasMap = Boolean(mapAd?.funnel_snapshot?.funnel_map);
                  return (
                    <button
                      type="button"
                      onClick={() => mapAd && onInspectFunnel(mapAd)}
                      title={`Abrir Mapa do Funil de ${group.pageName}`}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                        hasMap
                          ? "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      <GitBranch className="w-3.5 h-3.5" />
                      {hasMap ? "Ver Mapa do Funil" : "Mapa do Funil"}
                    </button>
                  );
                })()}
                {group.facebookUrl && (
                  <a
                    href={group.facebookUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`Abrir Facebook de ${group.pageName}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-xs font-medium text-blue-700 transition-colors"
                  >
                    <Facebook className="w-3.5 h-3.5" />
                    Facebook
                  </a>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setCollapsed((prev) => ({ ...prev, [group.groupKey]: !prev[group.groupKey] }))
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-600 cursor-pointer"
                >
                  {isCollapsed ? (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" />
                      Mostrar ({group.items.length})
                    </>
                  ) : (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" />
                      Recolher
                    </>
                  )}
                </button>
              </div>
            </div>

            {!isCollapsed && (
              <div className="p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {group.items.map((ad) => (
                  <SpyAdCard
                    key={ad.id}
                    ad={ad}
                    onDelete={onDeleteAd}
                    onAnalyze={onAnalyzeAd}
                    onInspectFunnel={onInspectFunnel}
                    onTranscribe={onTranscribeAd}
                  />
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
};
