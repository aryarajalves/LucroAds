import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Ban, Loader2 } from "lucide-react";

export interface BlockAdvertiserTarget {
  pageName: string;
  pageId: string | null;
  count: number;
}

interface SpyConfirmBlockModalProps {
  target: BlockAdvertiserTarget | null;
  blocking: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}

export const SpyConfirmBlockModal: React.FC<SpyConfirmBlockModalProps> = ({
  target,
  blocking,
  onCancel,
  onConfirm,
}) => {
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (target) setReason("");
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !blocking) onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [target, blocking, onCancel]);

  if (!target) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9000] flex items-center justify-center bg-slate-900/60 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="spy-confirm-block-title"
    >
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 max-w-md w-full overflow-hidden">
        <div className="p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-red-50 text-red-600 flex items-center justify-center shrink-0">
              <Ban className="w-5 h-5" />
            </div>
            <div>
              <h3 id="spy-confirm-block-title" className="text-base font-semibold text-slate-900">
                Bloquear anunciante na Blacklist?
              </h3>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                <strong>{target.pageName}</strong> ({target.count}{" "}
                {target.count === 1 ? "criativo" : "criativos"} nesta busca) não aparecerá mais nos
                resultados do <strong>Explorar</strong>. Seus anúncios já salvos na coleção não serão
                afetados.
              </p>
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="spy-block-reason"
              className="text-xs font-medium text-slate-700"
            >
              Motivo (opcional)
            </label>
            <input
              id="spy-block-reason"
              type="text"
              name="spy_block_reason_input"
              maxLength={200}
              autoComplete="off"
              disabled={blocking}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ex.: E-commerce, fora do meu nicho..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700 outline-none focus:border-red-400"
            />
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={blocking}
            onClick={onCancel}
            className="px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={blocking}
            onClick={() => onConfirm(reason.trim())}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium cursor-pointer disabled:opacity-60"
          >
            {blocking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Ban className="w-3.5 h-3.5" />}
            {blocking ? "Bloqueando..." : "Confirmar Bloqueio"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
