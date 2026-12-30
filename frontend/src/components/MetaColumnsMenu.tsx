import React, { useEffect, useRef, useState } from "react";
import { Check, Columns3, RotateCcw } from "lucide-react";

export type MetaColumnKey =
  | "budget"
  | "last_sync"
  | "sales"
  | "cpa"
  | "spend"
  | "revenue"
  | "profit"
  | "roas"
  | "impressions"
  | "clicks";

export const DEFAULT_META_COLUMNS: Record<MetaColumnKey, boolean> = {
  budget: true,
  last_sync: false,
  sales: true,
  cpa: true,
  spend: true,
  revenue: true,
  profit: true,
  roas: true,
  impressions: false,
  clicks: false,
};

const COLUMN_ITEMS: { key: MetaColumnKey; label: string }[] = [
  { key: "budget", label: "Orçamento" },
  { key: "last_sync", label: "Últ. Atualização" },
  { key: "sales", label: "Vendas" },
  { key: "cpa", label: "CPA" },
  { key: "spend", label: "Gastos" },
  { key: "revenue", label: "Faturamento" },
  { key: "profit", label: "Lucro" },
  { key: "roas", label: "ROAS" },
  { key: "impressions", label: "Impressões" },
  { key: "clicks", label: "Cliques" },
];

interface MetaColumnsMenuProps {
  visibleColumns: Record<MetaColumnKey, boolean>;
  onToggleColumn: (key: MetaColumnKey) => void;
  onResetDefaults: () => void;
}

export const MetaColumnsMenu: React.FC<MetaColumnsMenuProps> = ({
  visibleColumns,
  onToggleColumn,
  onResetDefaults,
}) => {
  const [open, setOpen] = useState(false);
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
          className="absolute right-0 mt-1.5 w-56 rounded-xl bg-white border border-slate-200 shadow-lg z-40 py-2"
        >
          <div className="px-3 pb-1.5 mb-1 border-b border-slate-100 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Colunas visíveis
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

          <div className="max-h-64 overflow-y-auto px-1.5 space-y-0.5">
            {COLUMN_ITEMS.map((col) => {
              const checked = visibleColumns[col.key];
              return (
                <button
                  key={col.key}
                  type="button"
                  onClick={() => onToggleColumn(col.key)}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs text-slate-700 hover:bg-slate-50"
                >
                  <span>{col.label}</span>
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
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
