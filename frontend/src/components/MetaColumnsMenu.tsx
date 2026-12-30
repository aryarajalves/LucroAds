import React, { useEffect, useRef, useState } from "react";
import { Check, Columns3, GripVertical, RotateCcw } from "lucide-react";

export type MetaColumnKey =
  | "budget"
  | "last_sync"
  | "sales"
  | "order_bumps"
  | "order_bump_revenue"
  | "cpa"
  | "spend"
  | "revenue"
  | "profit"
  | "roas"
  | "cpc"
  | "ctr"
  | "cpm"
  | "landing_page_views"
  | "cost_per_view"
  | "initiate_checkout"
  | "cost_per_ic"
  | "impressions"
  | "clicks";

export const DEFAULT_META_COLUMNS: Record<MetaColumnKey, boolean> = {
  budget: true,
  last_sync: false,
  sales: true,
  order_bumps: true,
  order_bump_revenue: false,
  cpa: true,
  spend: true,
  revenue: true,
  profit: true,
  roas: true,
  cpc: false,
  ctr: false,
  cpm: false,
  landing_page_views: false,
  cost_per_view: false,
  initiate_checkout: false,
  cost_per_ic: false,
  impressions: false,
  clicks: false,
};

export const DEFAULT_META_COLUMN_ORDER: MetaColumnKey[] = [
  "budget",
  "last_sync",
  "sales",
  "order_bumps",
  "order_bump_revenue",
  "cpa",
  "spend",
  "revenue",
  "profit",
  "roas",
  "cpc",
  "ctr",
  "cpm",
  "landing_page_views",
  "cost_per_view",
  "initiate_checkout",
  "cost_per_ic",
  "impressions",
  "clicks",
];

const COLUMN_LABELS: Record<MetaColumnKey, string> = {
  budget: "Orçamento",
  last_sync: "Últ. Atualização",
  sales: "Vendas",
  order_bumps: "Order Bumps",
  order_bump_revenue: "Fat. Order Bump",
  cpa: "CPA",
  spend: "Gastos",
  revenue: "Faturamento",
  profit: "Lucro",
  roas: "ROAS",
  cpc: "CPC",
  ctr: "CTR",
  cpm: "CPM",
  landing_page_views: "Views na Página",
  cost_per_view: "Custo / View",
  initiate_checkout: "Init. Checkout (IC)",
  cost_per_ic: "Custo / IC",
  impressions: "Impressões",
  clicks: "Cliques",
};

const META_COLUMNS_KEY = "lucroads_meta_columns_v1";
const META_COLUMN_ORDER_KEY = "lucroads_meta_column_order_v1";

export function normalizeColumnOrder(input?: unknown): MetaColumnKey[] {
  const validSet = new Set<string>(DEFAULT_META_COLUMN_ORDER);
  const seen = new Set<MetaColumnKey>();
  const result: MetaColumnKey[] = [];

  if (Array.isArray(input)) {
    for (const item of input) {
      if (typeof item === "string" && validSet.has(item)) {
        const key = item as MetaColumnKey;
        if (!seen.has(key)) {
          seen.add(key);
          result.push(key);
        }
      }
    }
  }
  for (const key of DEFAULT_META_COLUMN_ORDER) {
    if (!seen.has(key)) {
      result.push(key);
    }
  }
  return result;
}

export function reorderMetaColumns(
  order: MetaColumnKey[],
  sourceKey: MetaColumnKey,
  targetKey: MetaColumnKey
): MetaColumnKey[] {
  if (sourceKey === targetKey) return order;
  const fromIdx = order.indexOf(sourceKey);
  const toIdx = order.indexOf(targetKey);
  if (fromIdx === -1 || toIdx === -1) return order;
  const next = [...order];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export function loadSavedMetaColumns(): Record<MetaColumnKey, boolean> {
  try {
    const raw = localStorage.getItem(META_COLUMNS_KEY);
    if (!raw) return { ...DEFAULT_META_COLUMNS };
    return { ...DEFAULT_META_COLUMNS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_META_COLUMNS };
  }
}

export function saveMetaColumns(cols: Record<MetaColumnKey, boolean>): void {
  localStorage.setItem(META_COLUMNS_KEY, JSON.stringify(cols));
}

export function loadSavedMetaColumnOrder(): MetaColumnKey[] {
  try {
    const raw = localStorage.getItem(META_COLUMN_ORDER_KEY);
    if (!raw) return [...DEFAULT_META_COLUMN_ORDER];
    return normalizeColumnOrder(JSON.parse(raw));
  } catch {
    return [...DEFAULT_META_COLUMN_ORDER];
  }
}

export function saveMetaColumnOrder(order: MetaColumnKey[]): void {
  localStorage.setItem(META_COLUMN_ORDER_KEY, JSON.stringify(order));
}

interface MetaColumnsMenuProps {
  visibleColumns: Record<MetaColumnKey, boolean>;
  columnOrder?: MetaColumnKey[];
  onToggleColumn: (key: MetaColumnKey) => void;
  onReorderColumns?: (sourceKey: MetaColumnKey, targetKey: MetaColumnKey) => void;
  onResetDefaults: () => void;
}

export const MetaColumnsMenu: React.FC<MetaColumnsMenuProps> = ({
  visibleColumns,
  columnOrder,
  onToggleColumn,
  onReorderColumns,
  onResetDefaults,
}) => {
  const [open, setOpen] = useState(false);
  const [draggedKey, setDraggedKey] = useState<MetaColumnKey | null>(null);
  const [dragOverKey, setDragOverKey] = useState<MetaColumnKey | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const activeCount = Object.values(visibleColumns).filter(Boolean).length;
  const orderedKeys = normalizeColumnOrder(columnOrder);

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${
          open
            ? "bg-blue-50 border-blue-300 text-blue-700"
            : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
        }`}
      >
        <Columns3 className="w-3.5 h-3.5" />
        <span>Colunas ({activeCount})</span>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-1.5 w-60 rounded-xl bg-white border border-slate-200 shadow-lg z-40 py-2"
        >
          <div className="px-3 pb-1.5 mb-1 border-b border-slate-100 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Colunas (arraste p/ ordenar)
            </span>
            <button
              type="button"
              onClick={onResetDefaults}
              className="inline-flex items-center gap-1 text-[11px] text-blue-600 hover:text-blue-800 font-medium"
            >
              <RotateCcw className="w-3 h-3" />
              Padrão
            </button>
          </div>

          <div className="max-h-72 overflow-y-auto px-1.5 space-y-0.5">
            {orderedKeys.map((key) => {
              const checked = visibleColumns[key];
              const isOver = dragOverKey === key && draggedKey !== key;
              return (
                <div
                  key={key}
                  draggable
                  onDragStart={(e) => {
                    setDraggedKey(key);
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", key);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    if (dragOverKey !== key) setDragOverKey(key);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const src = (draggedKey || e.dataTransfer.getData("text/plain")) as MetaColumnKey;
                    if (src && src !== key && onReorderColumns) onReorderColumns(src, key);
                    setDraggedKey(null);
                    setDragOverKey(null);
                  }}
                  onDragEnd={() => {
                    setDraggedKey(null);
                    setDragOverKey(null);
                  }}
                  className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs text-slate-700 hover:bg-slate-50 cursor-grab active:cursor-grabbing ${
                    isOver ? "bg-blue-50 ring-1 ring-blue-300" : ""
                  } ${draggedKey === key ? "opacity-50" : ""}`}
                >
                  <GripVertical className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                  <button
                    type="button"
                    onClick={() => onToggleColumn(key)}
                    className="flex-1 flex items-center justify-between text-left"
                  >
                    <span>{COLUMN_LABELS[key]}</span>
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center border ${
                        checked
                          ? "bg-blue-600 border-blue-600 text-white"
                          : "border-slate-300 bg-white"
                      }`}
                    >
                      {checked && <Check className="w-3 h-3" />}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
