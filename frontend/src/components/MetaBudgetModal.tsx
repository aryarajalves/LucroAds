import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { DollarSign, Loader2, X } from "lucide-react";

import { formatBRL } from "../lib/api";

interface MetaBudgetModalProps {
  isOpen: boolean;
  entityName: string;
  levelLabel: string;
  currentBudgetCents: number;
  saving: boolean;
  onClose: () => void;
  onConfirm: (newBudgetCents: number) => void;
}

export const MetaBudgetModal: React.FC<MetaBudgetModalProps> = ({
  isOpen,
  entityName,
  levelLabel,
  currentBudgetCents,
  saving,
  onClose,
  onConfirm,
}) => {
  const [valueStr, setValueStr] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      const initial = currentBudgetCents > 0 ? (currentBudgetCents / 100).toFixed(2).replace(".", ",") : "";
      setValueStr(initial);
      setError(null);
    }
  }, [isOpen, currentBudgetCents]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, saving, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = valueStr.trim().replace(/\./g, "").replace(",", ".");
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed) || parsed < 1) {
      setError("Informe um orçamento diário válido de pelo menos R$ 1,00.");
      return;
    }
    if (parsed > 1_000_000) {
      setError("Valor máximo permitido por alteração é R$ 1.000.000,00.");
      return;
    }
    setError(null);
    onConfirm(Math.round(parsed * 100));
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="meta-budget-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <DollarSign className="w-4 h-4" />
            </div>
            <div>
              <h3 id="meta-budget-modal-title" className="text-base font-semibold text-slate-900">
                Editar Orçamento Diário
              </h3>
              <p className="text-xs text-slate-500">{levelLabel} na Meta Ads</p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Fechar"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} autoComplete="off" className="p-5 space-y-4">
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5">
            <p className="text-xs text-slate-500">Item selecionado</p>
            <p className="text-sm font-medium text-slate-800 truncate" title={entityName}>
              {entityName}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Orçamento atual:{" "}
              <span className="font-semibold text-slate-700">{formatBRL(currentBudgetCents)}</span>
            </p>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="meta-daily-budget-input"
              className="block text-xs font-medium text-slate-600"
            >
              Novo orçamento diário (R$)
            </label>
            <input
              id="meta-daily-budget-input"
              name="meta_daily_budget_brl"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={valueStr}
              onChange={(e) => setValueStr(e.target.value)}
              placeholder="Ex.: 150,00"
              disabled={saving}
              className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-500"
            />
            <p className="text-[11px] text-slate-400">
              A alteração será enviada imediatamente para a Marketing API da Meta Ads.
            </p>
          </div>

          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-60"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Salvar na Meta
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
