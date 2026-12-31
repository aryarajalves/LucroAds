import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, Radar } from "lucide-react";

interface SpySearchProgressModalProps {
  isOpen: boolean;
  query: string;
  subtitle?: string;
}

const STEPS = [
  "Conectando à Biblioteca de Anúncios da Meta...",
  "Coletando vídeos, imagens, copies e variações ativas...",
  "Calculando Termômetro de Escala e Tipo de Funil...",
];

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export const SpySearchProgressModal: React.FC<SpySearchProgressModalProps> = ({
  isOpen,
  query,
  subtitle = "Isso pode levar de 5 a 40 segundos dependendo do provedor escolhido.",
}) => {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!isOpen) {
      setElapsed(0);
      return;
    }
    const timer = window.setInterval(() => {
      setElapsed((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen]);

  if (!isOpen) return null;

  const stepIndex = elapsed < 4 ? 0 : elapsed < 12 ? 1 : 2;

  return createPortal(
    <div
      className="fixed inset-0 z-[9200] flex items-center justify-center bg-slate-900/60 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="spy-search-progress-title"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-6 text-center space-y-4">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center relative">
          <Radar className="w-7 h-7 animate-pulse" />
          <Loader2 className="w-4 h-4 animate-spin text-blue-500 absolute -bottom-1 -right-1 bg-white rounded-full" />
        </div>

        <div>
          <h3 id="spy-search-progress-title" className="text-base font-semibold text-slate-900">
            Buscando anúncios ativos...
          </h3>
          {query && (
            <p className="text-xs font-medium text-blue-700 mt-1 truncate">
              Tema / Concorrente: &quot;{query}&quot;
            </p>
          )}
          <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">{subtitle}</p>
        </div>

        <div className="rounded-xl bg-slate-50 border border-slate-100 px-4 py-3 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-600 font-medium truncate">{STEPS[stepIndex]}</span>
            <span className="font-mono font-semibold text-blue-700 shrink-0 ml-2">
              {formatElapsed(elapsed)}
            </span>
          </div>
          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-blue-600 to-indigo-500 rounded-full transition-all duration-700"
              style={{ width: `${Math.min(92, 18 + elapsed * 3)}%` }}
            />
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
