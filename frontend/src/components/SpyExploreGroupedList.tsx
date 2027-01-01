import React, { useMemo, useState } from "react";
import { Ban, CheckSquare, ChevronDown, ChevronUp, Facebook, Flame, Instagram, Layers, Square, User } from "lucide-react";

import { BlockAdvertiserTarget } from "./SpyConfirmBlockModal";
import { SpyExploreResultCard, SpySearchResultItem } from "./SpyExploreResultCard";

interface AdvertiserGroup {
  groupKey: string;
  pageName: string;
  pageId: string | null;
  facebookUrl: string | null;
  instagramUrl: string | null;
  items: { item: SpySearchResultItem; key: string }[];
  scalingCount: number;
  maxActiveDays: number;
}

interface SpyExploreGroupedListProps {
  items: SpySearchResultItem[];
  groupByAdvertiser: boolean;
  savedKeys: Record<string, boolean>;
  savingKey: string | null;
  selectedKeys: Record<string, boolean>;
  onToggleSelectKey: (key: string) => void;
  onToggleSelectKeys: (keys: string[], select: boolean) => void;
  onRequestSave: (item: SpySearchResultItem, key: string) => void;
  onRequestBlock: (target: BlockAdvertiserTarget) => void;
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

export const SpyExploreGroupedList: React.FC<SpyExploreGroupedListProps> = ({
  items,
  groupByAdvertiser,
  savedKeys,
  savingKey,
  selectedKeys,
  onToggleSelectKey,
  onToggleSelectKeys,
  onRequestSave,
  onRequestBlock,
}) => {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const groups = useMemo<AdvertiserGroup[]>(() => {
    const map = new Map<string, AdvertiserGroup>();
    items.forEach((item, idx) => {
      const displayName = (item.page_name || "Anunciante sem nome").trim();
      const normKey = displayName.toLowerCase();
      const itemKey = item.external_ad_id || `${displayName}_${idx}`;
      const fbUrl =
        item.page_url && /^https?:\/\//i.test(item.page_url) ? item.page_url : null;
      const igUrl =
        item.instagram_url && /^https?:\/\//i.test(item.instagram_url) ? item.instagram_url : null;
      const existing = map.get(normKey);
      if (existing) {
        existing.items.push({ item, key: itemKey });
        if (!existing.pageId && item.page_id) existing.pageId = item.page_id;
        if (!existing.facebookUrl && fbUrl) existing.facebookUrl = fbUrl;
        if (!existing.instagramUrl && igUrl) existing.instagramUrl = igUrl;
        if (item.scale_status === "scaling") existing.scalingCount += 1;
        if (item.active_days > existing.maxActiveDays) existing.maxActiveDays = item.active_days;
      } else {
        map.set(normKey, {
          groupKey: normKey,
          pageName: displayName,
          pageId: item.page_id || null,
          facebookUrl: fbUrl,
          instagramUrl: igUrl,
          items: [{ item, key: itemKey }],
          scalingCount: item.scale_status === "scaling" ? 1 : 0,
          maxActiveDays: item.active_days || 0,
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
        {items.map((item, idx) => {
          const key = item.external_ad_id || `${item.page_name}_${idx}`;
          return (
            <SpyExploreResultCard
              key={key}
              item={item}
              isSaved={Boolean(savedKeys[key])}
              isSaving={savingKey === key}
              isSelected={Boolean(selectedKeys[key])}
              onToggleSelect={() => onToggleSelectKey(key)}
              onQuickSave={() => onRequestSave(item, key)}
            />
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {groups.map((group) => {
        const isCollapsed = Boolean(collapsed[group.groupKey]);
        const initial = group.pageName.charAt(0).toUpperCase() || "?";
        const selectableGroupKeys = group.items
          .filter(({ key }) => !savedKeys[key])
          .map(({ key }) => key);
        const allGroupSelected =
          selectableGroupKeys.length > 0 &&
          selectableGroupKeys.every((k) => Boolean(selectedKeys[k]));
        const selectedGroupCount = selectableGroupKeys.filter((k) => Boolean(selectedKeys[k])).length;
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
                {selectableGroupKeys.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onToggleSelectKeys(selectableGroupKeys, !allGroupSelected)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                      allGroupSelected || selectedGroupCount > 0
                        ? "border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {allGroupSelected ? (
                      <CheckSquare className="w-3.5 h-3.5" />
                    ) : (
                      <Square className="w-3.5 h-3.5" />
                    )}
                    {allGroupSelected
                      ? `Desmarcar (${selectableGroupKeys.length})`
                      : `Selecionar todos (${selectableGroupKeys.length})`}
                  </button>
                )}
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
                {group.instagramUrl && (
                  <a
                    href={group.instagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`Abrir Instagram de ${group.pageName}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-pink-200 bg-pink-50/70 hover:bg-pink-100 text-xs font-medium text-pink-700 transition-colors"
                  >
                    <Instagram className="w-3.5 h-3.5" />
                    Instagram
                  </a>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onRequestBlock({
                      pageName: group.pageName,
                      pageId: group.pageId,
                      count: group.items.length,
                    })
                  }
                  title={`Bloquear ${group.pageName} na Blacklist`}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50/70 hover:bg-red-100 text-xs font-medium text-red-700 cursor-pointer transition-colors"
                >
                  <Ban className="w-3.5 h-3.5" />
                  Bloquear
                </button>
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
                {group.items.map(({ item, key }) => (
                  <SpyExploreResultCard
                    key={key}
                    item={item}
                    isSaved={Boolean(savedKeys[key])}
                    isSaving={savingKey === key}
                    isSelected={Boolean(selectedKeys[key])}
                    onToggleSelect={() => onToggleSelectKey(key)}
                    onQuickSave={() => onRequestSave(item, key)}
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
