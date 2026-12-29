import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, CheckCircle2, Clock, Loader2 } from "lucide-react";

import { UiAuditSectionResult } from "../../types/api";

interface AuditProgressModalProps {
  isOpen: boolean;
  step: 1 | 2 | 3;
  stepLabel: string;
  sections: UiAuditSectionResult[];
}

function formatChronometer(elapsedMs: number): string {
  const totalTenths = Math.floor(elapsedMs / 100);
  const tenths = totalTenths % 10;
  const totalSeconds = Math.floor(totalTenths / 10);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${tenths}`;
}

export const AuditProgressModal: React.FC<AuditProgressModalProps> = ({
  isOpen,
  step,
  stepLabel,
  sections,
}) => {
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

  const progressPct = step === 1 ? 30 : step === 2 ? 70 : 95;

  return createPortal(
    <div
      className="fixed inset-0 z-[9200] flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(0, 0, 0, 0.78)" }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="audit-progress-title"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full p-6 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Loader2 className="w-5 h-5 text-blue-600 animate-spin shrink-0" />
            <div>
              <h3 id="audit-progress-title" className="text-base font-bold text-slate-900">
                Executando Auditoria da Plataforma
              </h3>
              <p className="text-xs text-slate-500">
                Etapa {step}/3 · {stepLabel}
              </p>
            </div>
          </div>

          <div
            data-testid="audit-chronometer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 text-slate-800 font-mono text-sm font-semibold"
          >
            <Clock className="w-4 h-4 text-blue-600" />
            <span>{formatChronometer(elapsedMs)}</span>
          </div>
        </div>

        <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full rounded-full bg-blue-600 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Telas testadas em segundo plano ({sections.length})
          </p>
          <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/50">
            {sections.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-400">
                Aguardando início da varredura de interface...
              </div>
            ) : (
              sections.map((sec) => (
                <div
                  key={sec.section_id}
                  className="px-4 py-2.5 flex items-center justify-between text-xs"
                >
                  <div className="flex items-center gap-2 font-medium text-slate-800">
                    {sec.status === "ok" ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                    )}
                    <span>{sec.label}</span>
                  </div>
                  <span className="text-slate-500">
                    {sec.buttons_tested} botões · {sec.duration_ms} ms
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
