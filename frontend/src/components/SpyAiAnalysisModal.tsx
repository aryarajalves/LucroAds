import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Copy, Loader2, RefreshCw, Sparkles, X, XCircle } from "lucide-react";

import { apiRequest } from "../lib/api";
import { SpyAiAnalysisData, SpySavedAdItem } from "./SpyAdCard";
import { useToast } from "./ToastProvider";

interface SpyAiAnalysisModalProps {
  ad: SpySavedAdItem | null;
  onClose: () => void;
  onAnalyzed: () => void;
}

export const SpyAiAnalysisModal: React.FC<SpyAiAnalysisModalProps> = ({
  ad,
  onClose,
  onAnalyzed,
}) => {
  const { showToast } = useToast();
  const [analysis, setAnalysis] = useState<SpyAiAnalysisData | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [loading, setLoading] = useState(false);
  const [productContext, setProductContext] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const runAnalysis = async (targetAd: SpySavedAdItem, forceRefresh: boolean) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ analysis: SpyAiAnalysisData; from_cache: boolean }>(
        `/api/spy/ads/${targetAd.id}/analyze`,
        {
          method: "POST",
          signal: controller.signal,
          body: JSON.stringify({
            product_context: productContext.trim() || undefined,
            force_refresh: forceRefresh,
          }),
        }
      );
      if (controller.signal.aborted) return;
      setAnalysis(res.analysis);
      setFromCache(res.from_cache);
      if (!res.from_cache) {
        showToast("Análise estratégica com IA concluída!", "success");
        onAnalyzed();
      }
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === "AbortError")) {
        return;
      }
      const msg = err instanceof Error ? err.message : "Erro ao analisar anúncio com IA.";
      setErrorMsg(msg);
      showToast(msg, "error");
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setLoading(false);
      }
    }
  };

  const handleCancelAnalysis = (closeAfter: boolean) => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    if (loading) {
      setLoading(false);
      showToast("Interpretação com IA cancelada.", "success");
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
      setAnalysis(null);
      setErrorMsg(null);
      return;
    }
    setProductContext("");
    if (ad.ai_analysis) {
      setAnalysis(ad.ai_analysis);
      setFromCache(true);
      setErrorMsg(null);
    } else {
      setAnalysis(null);
      runAnalysis(ad, false);
    }
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [ad]);

  useEffect(() => {
    if (!ad) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleCancelAnalysis(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ad, loading]);

  if (!ad) return null;

  const handleCopy = () => {
    if (!analysis) return;
    const text = [
      `Análise de Criativo — ${ad.page_name}`,
      `Gancho (Hook): ${analysis.hook}`,
      `Dor / Desejo: ${analysis.pain_or_desire}`,
      `Mecanismo Único: ${analysis.mechanism}`,
      `Oferta & CTA: ${analysis.offer_and_cta}`,
      "",
      "Pontos Fortes:",
      ...analysis.strengths.map((s) => `- ${s}`),
      "",
      "3 Ideias de Adaptação:",
      ...analysis.adaptation_ideas.map((s, i) => `${i + 1}. ${s}`),
    ].join("\n");
    navigator.clipboard.writeText(text).then(() => {
      showToast("Análise copiada para a área de transferência!", "success");
    });
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9000] flex items-center justify-center bg-slate-900/60 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="spy-ai-modal-title"
    >
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-5 h-5 text-purple-600 shrink-0" />
            <div className="min-w-0">
              <h3 id="spy-ai-modal-title" className="text-base font-semibold text-slate-900 truncate">
                Interpretação IA — {ad.page_name}
              </h3>
              {analysis && (
                <p className="text-[11px] text-slate-500">
                  {analysis.provider?.toUpperCase()} ({analysis.model}){" "}
                  {fromCache ? "• carregado do cache (0 créditos)" : "• gerado agora"}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleCancelAnalysis(true)}
            aria-label="Fechar"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4">
          {/* Contexto opcional do produto para reanálise */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              name="spy_ai_product_ctx"
              maxLength={300}
              autoComplete="off"
              value={productContext}
              onChange={(e) => setProductContext(e.target.value)}
              placeholder="Contexto do seu produto (opcional, ex.: Bússola Astrológica R$ 47 via Quiz)..."
              className="flex-1 min-w-[200px] rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700 outline-none focus:border-purple-500"
            />
            <button
              type="button"
              disabled={loading}
              onClick={() => runAnalysis(ad, true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-purple-200 bg-purple-50 hover:bg-purple-100 text-purple-700 text-xs font-medium disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              {analysis ? "Reanalisar" : "Analisar"}
            </button>
          </div>

          {loading ? (
            <div className="py-10 text-center text-slate-500 text-sm space-y-3">
              <div className="flex items-center justify-center gap-2">
                <Loader2 className="w-6 h-6 animate-spin text-purple-600" />
                <span>Interpretando gancho, dor, mecanismo e roteiros...</span>
              </div>
              <button
                type="button"
                onClick={() => handleCancelAnalysis(false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-medium cursor-pointer transition-colors"
              >
                <XCircle className="w-3.5 h-3.5" />
                Cancelar interpretação
              </button>
            </div>
          ) : errorMsg ? (
            <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-xs text-red-700 leading-relaxed">
              {errorMsg}
            </div>
          ) : analysis ? (
            <div className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-purple-100 bg-purple-50/40 p-3.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-purple-700">
                    Gancho (Hook)
                  </span>
                  <p className="text-xs text-slate-800 mt-1 leading-relaxed">{analysis.hook}</p>
                </div>
                <div className="rounded-xl border border-blue-100 bg-blue-50/40 p-3.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-blue-700">
                    Dor / Desejo Principal
                  </span>
                  <p className="text-xs text-slate-800 mt-1 leading-relaxed">{analysis.pain_or_desire}</p>
                </div>
                <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-3.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                    Ângulo / Mecanismo Único
                  </span>
                  <p className="text-xs text-slate-800 mt-1 leading-relaxed">{analysis.mechanism}</p>
                </div>
                <div className="rounded-xl border border-amber-100 bg-amber-50/40 p-3.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-800">
                    Oferta &amp; CTA
                  </span>
                  <p className="text-xs text-slate-800 mt-1 leading-relaxed">{analysis.offer_and_cta}</p>
                </div>
              </div>

              {analysis.strengths.length > 0 && (
                <div className="rounded-xl border border-slate-200 p-3.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    Pontos Fortes
                  </span>
                  <ul className="mt-1.5 space-y-1 text-xs text-slate-700 list-disc list-inside">
                    {analysis.strengths.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {analysis.adaptation_ideas.length > 0 && (
                <div className="rounded-xl border border-indigo-100 bg-indigo-50/30 p-3.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700">
                    3 Ideias de Adaptação para o seu Produto
                  </span>
                  <ol className="mt-1.5 space-y-1.5 text-xs text-slate-800 list-decimal list-inside">
                    {analysis.adaptation_ideas.map((idea, i) => (
                      <li key={i} className="leading-relaxed">
                        {idea}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          ) : null}
        </div>

        <div className="px-6 py-3.5 border-t border-slate-100 flex items-center justify-between gap-2 bg-slate-50/60">
          <button
            type="button"
            disabled={!analysis}
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 disabled:opacity-40 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            Copiar Análise
          </button>
          <button
            type="button"
            onClick={() => handleCancelAnalysis(true)}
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
