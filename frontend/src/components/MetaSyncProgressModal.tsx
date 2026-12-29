import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Clock, Facebook, Loader2 } from "lucide-react";

interface MetaSyncProgressModalProps {
  isOpen: boolean;
}

function formatChronometer(elapsedMs: number): string {
  const totalTenths = Math.floor(elapsedMs / 100);
  const tenths = totalTenths % 10;
  const totalSeconds = Math.floor(totalTenths / 10);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${tenths}`;
}

export const MetaSyncProgressModal: React.FC<MetaSyncProgressModalProps> = ({ isOpen }) => {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    if (!isOpen) {
      setElapsedMs(0);
      return;
    }
    const started = performance.now();
    const id = window.setInterval(() => {
      setElapsedMs(performance.now() - started);
    }, 100);
    return () => window.clearInterval(id);
  }, [isOpen]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9200] flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(0, 0, 0, 0.72)" }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="meta-sync-modal-title"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-6 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Facebook className="w-5 h-5" />
            </div>
            <div>
              <h3 id="meta-sync-modal-title" className="text-base font-bold text-slate-900">
                Sincronizando Meta Ads
              </h3>
              <p className="text-xs text-slate-500">Conectando à Meta Marketing API...</p>
            </div>
          </div>

          <div
            data-testid="meta-sync-chronometer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 text-slate-800 font-mono text-sm font-semibold shrink-0"
          >
            <Clock className="w-4 h-4 text-blue-600" />
            <span>{formatChronometer(elapsedMs)}</span>
          </div>
        </div>

        <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
          <div className="h-full w-2/3 rounded-full bg-blue-600 animate-pulse" />
        </div>

        <div className="flex items-start gap-2.5 rounded-xl bg-blue-50/60 border border-blue-100 p-3.5 text-xs text-slate-600">
          <Loader2 className="w-4 h-4 text-blue-600 animate-spin shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Buscando <strong>contas de anúncio</strong>, <strong>campanhas</strong>,{" "}
            <strong>conjuntos</strong>, <strong>anúncios</strong> e <strong>gastos diários</strong>.
            Isso pode levar alguns segundos — aguarde a conclusão.
          </p>
        </div>
      </div>
    </div>,
    document.body
  );
};
