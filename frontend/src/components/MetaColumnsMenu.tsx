import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Columns3, GripVertical, RotateCcw, Search } from "lucide-react";

export type MetaColumnKey =
  | "budget"
  | "last_sync"
  | "sales"
  | "pending_sales"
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
  | "frequency"
  | "hook_rate"
  | "hold_rate"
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
  pending_sales: false,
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
  frequency: false,
  hook_rate: false,
  hold_rate: false,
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
  "pending_sales",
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
  "frequency",
  "hook_rate",
  "hold_rate",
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
  pending_sales: "Pendentes (PIX)",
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
  frequency: "Frequência",
  hook_rate: "Hook Rate (3s)",
  hold_rate: "Hold Rate (ThruPlay)",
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
  const [filterText, setFilterText] = useState("");
  const [draggedKey, setDraggedKey] = useState<MetaColumnKey | null>(null);
  const [dragOverKey, setDragOverKey] = useState<MetaColumnKey | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number; maxHeight: number }>({
    top: 0,
    left: 0,
    maxHeight: 300,
  });
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (!open || !wrapRef.current) return;
    const updatePosition = () => {
      if (!wrapRef.current) return;
      const rect = wrapRef.current.getBoundingClientRect();
      const menuWidth = 256;
      const viewportW = window.innerWidth || 1280;
      const viewportH = window.innerHeight || 800;
      const left = Math.max(12, Math.min(rect.right - menuWidth, viewportW - menuWidth - 12));
      const spaceBelow = viewportH - rect.bottom - 16;
      const spaceAbove = rect.top - 16;
      const openUpward = spaceBelow < 260 && spaceAbove > spaceBelow;
      const maxHeight = Math.max(180, Math.min(340, (openUpward ? spaceAbove : spaceBelow) - 86));
      const top = openUpward
        ? Math.max(12, rect.top - (maxHeight + 92))
        : rect.bottom + 6;
      setMenuPos({ top, left, maxHeight });
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      setFilterText("");
      return;
    }
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      const insideBtn = wrapRef.current?.contains(target);
      const insideMenu = menuRef.current?.contains(target);
      if (!insideBtn && !insideMenu) {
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
  const filteredKeys = filterText.trim()
    ? orderedKeys.filter((k) =>
        COLUMN_LABELS[k].toLowerCase().includes(filterText.trim().toLowerCase())
      )
    : orderedKeys;

  const menuContent = open ? (
    <div
      ref={menuRef}
      role="menu"
      style={{ top: menuPos.top, left: menuPos.left }}
      className="fixed w-64 rounded-xl bg-white border border-slate-200 shadow-xl z-[70] py-2"
    >
      <div className="px-3 pb-1.5 mb-1.5 border-b border-slate-100 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Colunas (arraste p/ ordenar)
        </span>
        <button
          type="button"
          onClick={onResetDefaults}
          className="inline-flex items-center gap-1 text-[11px] text-blue-600 hover:text-blue-800 font-medium cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          Padrão
        </button>
      </div>

      <div className="px-2.5 pb-1.5">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filtrar coluna..."
            autoComplete="off"
            className="w-full rounded-lg border border-slate-200 bg-slate-50/70 pl-7 pr-2.5 py-1 text-xs text-slate-700 outline-none focus:border-blue-500 focus:bg-white"
          />
        </div>
      </div>

      <div
        style={{ maxHeight: menuPos.maxHeight }}
        className="overflow-y-auto px-1.5 pb-1 space-y-0.5"
      >
        {filteredKeys.length === 0 ? (
          <div className="px-2 py-3 text-center text-xs text-slate-400">
            Nenhuma coluna encontrada
          </div>
        ) : (
          filteredKeys.map((key) => {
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
                  className="flex-1 flex items-center justify-between text-left cursor-pointer"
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
          })
        )}
      </div>
    </div>
  ) : null;

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
          open
            ? "bg-blue-50 border-blue-300 text-blue-700"
            : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
        }`}
      >
        <Columns3 className="w-3.5 h-3.5" />
        <span>Colunas ({activeCount})</span>
      </button>

      {menuContent && createPortal(menuContent, document.body)}
    </div>
  );
};
