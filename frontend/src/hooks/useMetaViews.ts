import { useCallback, useEffect, useMemo, useState } from "react";

import {
  DEFAULT_META_COLUMN_ORDER,
  DEFAULT_META_COLUMNS,
  MetaColumnKey,
  normalizeColumnOrder,
} from "../components/MetaColumnsMenu";
import { MetaLevel } from "../types/api";

export type MetaTabKey = MetaLevel | "organic";
export const META_LEVEL_KEY = "utmfy_meta_level";

export function getSavedMetaLevel(): MetaTabKey {
  const v = localStorage.getItem(META_LEVEL_KEY) as MetaTabKey | null;
  return v && ["accounts", "campaigns", "adsets", "ads", "organic"].includes(v) ? v : "campaigns";
}

export interface SavedMetaFilters {
  statusFilter: string;
  categoryFilter: string;
  includeHidden: boolean;
  onlyWithSales: boolean;
}

export interface MetaViewPreset {
  id: string;
  name: string;
  isBuiltIn?: boolean;
  filters: SavedMetaFilters;
  visibleColumns: Record<MetaColumnKey, boolean>;
  columnOrder: MetaColumnKey[];
}

export const META_FILTERS_STORAGE_KEY = "lucroads_meta_filters_v1";
export const META_VIEWS_STORAGE_KEY = "lucroads_meta_views_v1";
export const META_ACTIVE_VIEW_KEY = "lucroads_meta_active_view_v1";

export const DEFAULT_META_FILTERS: SavedMetaFilters = {
  statusFilter: "ALL",
  categoryFilter: "ALL",
  includeHidden: false,
  onlyWithSales: false,
};

const VALID_STATUS = new Set(["ALL", "ACTIVE", "INACTIVE"]);
const VALID_CATEGORY = new Set(["ALL", "sales", "leads", "content"]);

export const BUILTIN_META_VIEWS: MetaViewPreset[] = [
  {
    id: "builtin_default",
    name: "Padrão",
    isBuiltIn: true,
    filters: { ...DEFAULT_META_FILTERS },
    visibleColumns: { ...DEFAULT_META_COLUMNS },
    columnOrder: [...DEFAULT_META_COLUMN_ORDER],
  },
  {
    id: "builtin_daily",
    name: "Operação Diária",
    isBuiltIn: true,
    filters: {
      statusFilter: "ACTIVE",
      categoryFilter: "sales",
      includeHidden: false,
      onlyWithSales: false,
    },
    visibleColumns: {
      ...DEFAULT_META_COLUMNS,
      pending_sales: true,
      order_bumps: true,
      cpa: true,
      spend: true,
      revenue: true,
      profit: true,
      roas: true,
    },
    columnOrder: [...DEFAULT_META_COLUMN_ORDER],
  },
  {
    id: "builtin_video",
    name: "Análise de Vídeo",
    isBuiltIn: true,
    filters: {
      statusFilter: "ACTIVE",
      categoryFilter: "sales",
      includeHidden: false,
      onlyWithSales: false,
    },
    visibleColumns: {
      ...DEFAULT_META_COLUMNS,
      budget: false,
      order_bumps: false,
      hook_rate: true,
      hold_rate: true,
      ctr: true,
      cpc: true,
      cpm: true,
      frequency: true,
      spend: true,
      sales: true,
      roas: true,
      profit: true,
    },
    columnOrder: normalizeColumnOrder([
      "spend",
      "sales",
      "roas",
      "profit",
      "hook_rate",
      "hold_rate",
      "ctr",
      "cpc",
      "cpm",
      "frequency",
      ...DEFAULT_META_COLUMN_ORDER,
    ]),
  },
];

function sanitizeFilters(raw: unknown): SavedMetaFilters {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_META_FILTERS };
  const obj = raw as Record<string, unknown>;
  const status = typeof obj.statusFilter === "string" && VALID_STATUS.has(obj.statusFilter)
    ? obj.statusFilter
    : "ALL";
  const category = typeof obj.categoryFilter === "string" && VALID_CATEGORY.has(obj.categoryFilter)
    ? obj.categoryFilter
    : "ALL";
  return {
    statusFilter: status,
    categoryFilter: category,
    includeHidden: Boolean(obj.includeHidden),
    onlyWithSales: Boolean(obj.onlyWithSales),
  };
}

export function loadSavedMetaFilters(): SavedMetaFilters {
  try {
    const raw = localStorage.getItem(META_FILTERS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_META_FILTERS };
    return sanitizeFilters(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_META_FILTERS };
  }
}

export function loadCustomMetaViews(): MetaViewPreset[] {
  try {
    const raw = localStorage.getItem(META_VIEWS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((v) => v && typeof v.id === "string" && typeof v.name === "string" && v.name.trim())
      .map((v) => ({
        id: String(v.id),
        name: String(v.name).trim().slice(0, 50),
        isBuiltIn: false,
        filters: sanitizeFilters(v.filters),
        visibleColumns: { ...DEFAULT_META_COLUMNS, ...(v.visibleColumns || {}) },
        columnOrder: normalizeColumnOrder(v.columnOrder),
      }));
  } catch {
    return [];
  }
}

export function useMetaViews() {
  const [filters, setFilters] = useState<SavedMetaFilters>(loadSavedMetaFilters);
  const [customViews, setCustomViews] = useState<MetaViewPreset[]>(loadCustomMetaViews);
  const [activeViewId, setActiveViewId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(META_ACTIVE_VIEW_KEY);
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(META_FILTERS_STORAGE_KEY, JSON.stringify(filters));
    } catch {
      // ignora erro em modo privado
    }
  }, [filters]);

  useEffect(() => {
    try {
      localStorage.setItem(META_VIEWS_STORAGE_KEY, JSON.stringify(customViews));
    } catch {
      // ignora erro em modo privado
    }
  }, [customViews]);

  useEffect(() => {
    try {
      if (activeViewId) localStorage.setItem(META_ACTIVE_VIEW_KEY, activeViewId);
      else localStorage.removeItem(META_ACTIVE_VIEW_KEY);
    } catch {
      // ignora
    }
  }, [activeViewId]);

  const allViews = useMemo(() => [...BUILTIN_META_VIEWS, ...customViews], [customViews]);

  const setStatusFilter = useCallback((statusFilter: string) => {
    setFilters((prev) => ({ ...prev, statusFilter }));
    setActiveViewId(null);
  }, []);

  const setCategoryFilter = useCallback((categoryFilter: string) => {
    setFilters((prev) => ({ ...prev, categoryFilter }));
    setActiveViewId(null);
  }, []);

  const toggleIncludeHidden = useCallback(() => {
    setFilters((prev) => ({ ...prev, includeHidden: !prev.includeHidden }));
    setActiveViewId(null);
  }, []);

  const toggleOnlyWithSales = useCallback(() => {
    setFilters((prev) => ({ ...prev, onlyWithSales: !prev.onlyWithSales }));
    setActiveViewId(null);
  }, []);

  const applyView = useCallback(
    (
      view: MetaViewPreset,
      applyColumns: (cols: Record<MetaColumnKey, boolean>, order?: MetaColumnKey[]) => void
    ) => {
      setFilters({ ...view.filters });
      applyColumns(view.visibleColumns, view.columnOrder);
      setActiveViewId(view.id);
    },
    []
  );

  const saveCurrentView = useCallback(
    (
      name: string,
      visibleColumns: Record<MetaColumnKey, boolean>,
      columnOrder: MetaColumnKey[]
    ): MetaViewPreset | null => {
      const cleanName = name.trim().slice(0, 50);
      if (!cleanName) return null;
      const newView: MetaViewPreset = {
        id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: cleanName,
        isBuiltIn: false,
        filters: { ...filters },
        visibleColumns: { ...visibleColumns },
        columnOrder: [...columnOrder],
      };
      setCustomViews((prev) => [...prev, newView]);
      setActiveViewId(newView.id);
      return newView;
    },
    [filters]
  );

  const deleteCustomView = useCallback((viewId: string) => {
    setCustomViews((prev) => prev.filter((v) => v.id !== viewId));
    setActiveViewId((curr) => (curr === viewId ? null : curr));
  }, []);

  return {
    filters,
    setStatusFilter,
    setCategoryFilter,
    toggleIncludeHidden,
    toggleOnlyWithSales,
    allViews,
    activeViewId,
    applyView,
    saveCurrentView,
    deleteCustomView,
  };
}
