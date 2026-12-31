import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Copy, FileText, Loader2, Mic, RefreshCw, X, XCircle } from "lucide-react";

import { apiRequest } from "../lib/api";
import { SpySavedAdItem, SpyTranscriptData } from "./SpyAdCard";
import { useToast } from "./ToastProvider";

interface SpyTranscriptModalProps {
  ad: SpySavedAdItem | null;
  onClose: () => void;
  onTranscribed: () => void;
}

export const SpyTranscriptModal: React.FC<SpyTranscriptModalProps> = ({
  ad,
  onClose,
  onTranscribed,
}) => {
  const { showToast } = useToast();
  const [data, setData] = useState<SpyTranscriptData | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"script" | "literal">("script");
  const abortRef = useRef<AbortController | null>(null);

  const runTranscribe = async (targetAd: SpySavedAdItem, forceRefresh: boolean) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ transcript: SpyTranscriptData; from_cache: boolean }>(
        `/api/spy/ads/${targetAd.id}/transcribe`,
        {
          method: "POST",
          signal: controller.signal,
          body: JSON.stringify({ force_refresh: forceRefresh }),
        }
      );
      if (controller.signal.aborted) return;
      setData(res.transcript);
      setFromCache(res.from_cache);
      if (!res.from_cache) {
        showToast("Vídeo transcrito e roteiro salvo com sucesso!", "success");
        onTranscribed();
      }
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === "AbortError")) {
        return;
      }
      const msg = err instanceof Error ? err.message : "Erro ao transcrever vídeo.";
      setErrorMsg(msg);
      showToast(msg, "error");
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setLoading(false);
      }
    }
  };

  const handleCancelTranscribe = (closeAfter: boolean) => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    if (loading) {
      setLoading(false);
      showToast("Transcrição cancelada.", "success");
    }
    if (closeAfter) {
      onClose();
    }
  };

  useEffect(() => {
    if (!ad) {
      abortRef.current?.abort();
      abortRef.current = null;
      setLoading(false);
      setData(null);
      setErrorMsg(null);
      return;
    }
    setViewMode("script");
    if (ad.transcript) {
      setData(ad.transcript);
      setFromCache(true);
      setErrorMsg(null);
    } else {
      setData(null);
      runTranscribe(ad, false);
    }
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [ad]);

  useEffect(() => {
    if (!ad) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleCancelTranscribe(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ad, loading]);

  if (!ad) return null;

  const handleCopy = (content: string, label: string) => {
    if (!content) return;
    navigator.clipboard.writeText(content).then(() => {
      showToast(`${label} copiado para a área de transferência!`, "success");
    });
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9000] flex items-center justify-center bg-slate-900/60 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="spy-transcript-modal-title"
    >
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Mic className="w-5 h-5 text-emerald-600 shrink-0" />
            <div className="min-w-0">
              <h3 id="spy-transcript-modal-title" className="text-base font-semibold text-slate-900 truncate">
                Transcrição &amp; Roteiro — {ad.page_name}
              </h3>
              {data && (
                <p className="text-[11px] text-slate-500">
                  Idioma: {data.detected_language || "Detectado"} • {data.transcription_model || "OpenAI"}{" "}
                  {fromCache ? "• salvo no banco (0 créditos)" : "• gerado e salvo agora"}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleCancelTranscribe(true)}
            aria-label="Fechar"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4">
          {/* Barra superior de alternância Roteiro vs Transcrição Literal + Retranscrever */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode("script")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                  viewMode === "script"
                    ? "bg-white text-emerald-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                Roteiro Estruturado
              </button>
              <button
                type="button"
                onClick={() => setViewMode("literal")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                  viewMode === "literal"
                    ? "bg-white text-emerald-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Mic className="w-3.5 h-3.5" />
                Transcrição Literal
              </button>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={() => runTranscribe(ad, true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-medium disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              {data ? "Retranscrever" : "Transcrever"}
            </button>
          </div>

          {loading ? (
            <div className="py-10 text-center text-slate-500 text-sm space-y-3">
              <Loader2 className="w-6 h-6 animate-spin inline text-emerald-600" />
              <p className="font-medium text-slate-700">
                Transcrevendo áudio do vídeo e montando roteiro completo...
              </p>
              <p className="text-xs text-slate-400">
                Isso leva alguns segundos e ficará salvo automaticamente na sua coleção.
              </p>
              <button
                type="button"
                onClick={() => handleCancelTranscribe(false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-medium cursor-pointer transition-colors"
              >
                <XCircle className="w-3.5 h-3.5" />
                Cancelar transcrição
              </button>
            </div>
          ) : errorMsg ? (
            <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-xs text-red-700 leading-relaxed">
              {errorMsg}
            </div>
          ) : data ? (
            viewMode === "script" ? (
              <div className="space-y-3">
                {data.script_sections && data.script_sections.length > 0 && (
                  <div className="space-y-2.5">
                    {data.script_sections.map((sec, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-slate-200/90 bg-slate-50/50 p-3.5 space-y-1"
                      >
                        <span className="inline-block text-[11px] font-semibold uppercase tracking-wide text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded">
                          {sec.stage}
                        </span>
                        <p className="text-xs text-slate-800 whitespace-pre-line leading-relaxed pt-1">
                          {sec.text}
                        </p>
                        {sec.notes && (
                          <p className="text-[11px] text-slate-500 italic pt-0.5">
                            Direção: {sec.notes}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {!(
                  data.script_sections?.length === 1 &&
                  data.full_script_markdown.trim() === data.full_transcript.trim()
                ) && (
                  <div className="rounded-xl border border-emerald-100 bg-emerald-50/30 p-3.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">
                      Roteiro Completo Pronto para Copiar
                    </span>
                    <pre className="mt-2 text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed">
                      {data.full_script_markdown}
                    </pre>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                  Transcrição Literal do Áudio
                </span>
                <p className="mt-2 text-xs text-slate-800 whitespace-pre-line leading-relaxed">
                  {data.full_transcript}
                </p>
              </div>
            )
          ) : null}
        </div>

        <div className="px-6 py-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!data?.full_script_markdown}
              onClick={() => handleCopy(data?.full_script_markdown || "", "Roteiro completo")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-xs font-medium text-emerald-800 disabled:opacity-40 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              Copiar Roteiro
            </button>
            <button
              type="button"
              disabled={!data?.full_transcript}
              onClick={() => handleCopy(data?.full_transcript || "", "Transcrição literal")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 disabled:opacity-40 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              Copiar Transcrição
            </button>
          </div>
          <button
            type="button"
            onClick={() => handleCancelTranscribe(true)}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-xs font-medium text-white cursor-pointer"
          >
            {loading ? "Cancelar e Fechar" : "Fechar"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
