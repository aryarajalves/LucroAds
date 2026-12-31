import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  Bot,
  Check,
  Copy,
  ExternalLink,
  FileJson,
  GitBranch,
  Lightbulb,
  Loader2,
  ShieldAlert,
  Sparkles,
  Upload,
  Wand2,
  XCircle,
} from "lucide-react";

import { apiRequest, formatDateTimeBR } from "../lib/api";
import { SpyFunnelSnapshotData, SpySavedAdItem } from "./SpyAdCard";
import { useToast } from "./ToastProvider";

export interface FunnelMapNode {
  id: string;
  parent_id: string | null;
  branch_label?: string | null;
  type: string;
  title: string;
  url?: string | null;
  price?: string | null;
  summary?: string | null;
  triggers?: string[];
  objections?: string[];
  modeling_tip?: string | null;
}

export interface SpyFunnelMapData {
  title: string;
  summary?: string | null;
  generated_by?: string;
  updated_at?: string;
  nodes: FunnelMapNode[];
}

const NODE_STYLE: Record<string, { label: string; badge: string; border: string }> = {
  ad: { label: "Anúncio", badge: "bg-purple-100 text-purple-800", border: "border-purple-300" },
  presell: { label: "Presell", badge: "bg-sky-100 text-sky-800", border: "border-sky-300" },
  quiz: { label: "Quiz", badge: "bg-indigo-100 text-indigo-800", border: "border-indigo-300" },
  vsl: { label: "VSL / PV", badge: "bg-blue-100 text-blue-800", border: "border-blue-300" },
  checkout: { label: "Checkout", badge: "bg-emerald-100 text-emerald-800", border: "border-emerald-300" },
  order_bump: { label: "Order Bump", badge: "bg-amber-100 text-amber-800", border: "border-amber-300" },
  upsell: { label: "Upsell", badge: "bg-teal-100 text-teal-800", border: "border-teal-300" },
  downsell: { label: "Downsell", badge: "bg-rose-100 text-rose-800", border: "border-rose-300" },
  thankyou: { label: "Obrigado", badge: "bg-slate-200 text-slate-700", border: "border-slate-300" },
  other: { label: "Etapa", badge: "bg-slate-100 text-slate-700", border: "border-slate-300" },
};

interface SpyFunnelMindMapProps {
  ad: SpySavedAdItem;
  funnelMap: SpyFunnelMapData | null;
  onSaved: (snapshot: SpyFunnelSnapshotData) => void;
}

export const SpyFunnelMindMap: React.FC<SpyFunnelMindMapProps> = ({
  ad,
  funnelMap,
  onSaved,
}) => {
  const { showToast } = useToast();
  const [selectedId, setSelectedId] = useState<string | null>(funnelMap?.nodes?.[0]?.id || null);
  const [importOpen, setImportOpen] = useState(false);
  const [jsonText, setJsonText] = useState("");
  const [applyAll, setApplyAll] = useState(true);
  const [importing, setImporting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setSelectedId(funnelMap?.nodes?.[0]?.id || null);
  }, [funnelMap]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  const handleGenerateAuto = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setGenerating(true);
    try {
      const res = await apiRequest<{ funnel_snapshot: SpyFunnelSnapshotData }>(
        `/api/spy/ads/${ad.id}/generate-funnel-map`,
        {
          method: "POST",
          signal: controller.signal,
          body: JSON.stringify({ apply_to_advertiser: applyAll }),
        }
      );
      if (controller.signal.aborted) return;
      showToast("Mapa Mental do Funil gerado e salvo com sucesso!", "success");
      onSaved(res.funnel_snapshot);
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === "AbortError")) {
        return;
      }
      showToast(err instanceof Error ? err.message : "Erro ao gerar mapa do funil.", "error");
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setGenerating(false);
      }
    }
  };

  const handleCancelGenerate = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setGenerating(false);
    showToast("Geração do mapa cancelada.", "success");
  };

  const levels = useMemo<FunnelMapNode[][]>(() => {
    const nodes = funnelMap?.nodes || [];
    if (nodes.length === 0) return [];
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const depthOf = (n: FunnelMapNode, seen = new Set<string>()): number => {
      if (!n.parent_id || !byId.has(n.parent_id) || seen.has(n.id)) return 0;
      seen.add(n.id);
      return 1 + depthOf(byId.get(n.parent_id)!, seen);
    };
    const grouped = new Map<number, FunnelMapNode[]>();
    nodes.forEach((n) => {
      const d = depthOf(n);
      const list = grouped.get(d) || [];
      list.push(n);
      grouped.set(d, list);
    });
    return Array.from(grouped.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, list]) => list);
  }, [funnelMap]);

  const selectedNode = useMemo(() => {
    const nodes = funnelMap?.nodes || [];
    return nodes.find((n) => n.id === selectedId) || nodes[0] || null;
  }, [funnelMap, selectedId]);

  const mcpPrompt = [
    `Faça o Raio-X completo do funil do anúncio #${ad.id} ("${ad.page_name}") no LucroAds via MCP.`,
    `1. Chame get_spy_ad_details(ad_id=${ad.id}) para ver a copy, transcrição e URL de destino (${ad.destination_url || "ver no detalhe"}).`,
    `2. Navegue pelo funil real passo a passo (presell/quiz, perguntas, VSL/PV, checkout, order bumps, upsells) analisando promessa, gatilhos, preços e objeções.`,
    `3. Salve a árvore de decisão completa de volta no LucroAds chamando save_spy_funnel_map(ad_id=${ad.id}, apply_to_advertiser=true, funnel_map={ title, summary, generated_by: "antigravity_mcp", nodes: [{ id, parent_id, branch_label, type, title, url, price, summary, triggers, objections, modeling_tip }] }).`,
  ].join("\n");

  const handleCopyPrompt = () => {
    navigator.clipboard.writeText(mcpPrompt).then(() => {
      setCopiedPrompt(true);
      showToast("Comando MCP copiado! Cole no Antigravity ou Claude Code.", "success");
      setTimeout(() => setCopiedPrompt(false), 2500);
    });
  };

  const handleImportJson = async () => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      showToast("JSON inválido. Verifique a sintaxe antes de importar.", "error");
      return;
    }
    setImporting(true);
    try {
      const payloadMap =
        parsed && typeof parsed === "object" && "funnel_map" in parsed
          ? (parsed as { funnel_map: unknown }).funnel_map
          : parsed;
      const res = await apiRequest<{ funnel_snapshot: SpyFunnelSnapshotData }>(
        `/api/spy/ads/${ad.id}/funnel-map`,
        {
          method: "PUT",
          body: JSON.stringify({
            funnel_map: payloadMap,
            apply_to_advertiser: applyAll,
          }),
        }
      );
      showToast("Mapa Mental do Funil importado e salvo com sucesso!", "success");
      setImportOpen(false);
      setJsonText("");
      onSaved(res.funnel_snapshot);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao salvar mapa do funil.", "error");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Barra de Geração Automática (1 clique) + MCP + Importar JSON */}
      <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/50 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <Bot className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-indigo-950">
              Raio-X Automático do Funil (1 clique) ou via MCP
            </p>
            <p className="text-[11px] text-indigo-800/80 mt-0.5">
              Rastreia a página de destino e checkout automaticamente com IA (~R$ 0,01), ou use o Comando MCP para quizzes interativos.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {generating ? (
            <button
              type="button"
              onClick={handleCancelGenerate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium cursor-pointer"
            >
              <XCircle className="w-3.5 h-3.5" />
              Cancelar Geração
            </button>
          ) : (
            <button
              type="button"
              onClick={handleGenerateAuto}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium cursor-pointer shadow-sm"
            >
              <Wand2 className="w-3.5 h-3.5" />
              {funnelMap ? "Regerar Mapa (IA)" : "Gerar Mapa Automático"}
            </button>
          )}
          <button
            type="button"
            disabled={generating}
            onClick={handleCopyPrompt}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-700 text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            {copiedPrompt ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedPrompt ? "Copiado!" : "Comando MCP"}
          </button>
          <button
            type="button"
            disabled={generating}
            onClick={() => setImportOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            <FileJson className="w-3.5 h-3.5" />
            Importar JSON
          </button>
        </div>
      </div>

      {generating && (
        <div className="rounded-xl border border-indigo-200 bg-white py-8 px-4 text-center space-y-2">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-600 mx-auto" />
          <p className="text-xs font-semibold text-slate-800">
            Rastreando páginas do funil e montando Árvore de Decisão...
          </p>
          <p className="text-[11px] text-slate-500">
            Analisando copy, promessa, preços, checkout e gatilhos mentais.
          </p>
        </div>
      )}

      {/* Caixa de Importação Manual de JSON */}
      {importOpen && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800">
              Colar JSON do Mapa Mental / Árvore de Decisão
            </span>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={applyAll}
                onChange={(e) => setApplyAll(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              Aplicar para todos os criativos de &quot;{ad.page_name}&quot;
            </label>
          </div>
          <textarea
            rows={6}
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            placeholder='{"title":"Funil Completo","nodes":[{"id":"n1","parent_id":null,"type":"ad","title":"Anúncio","summary":"..."}]}'
            className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs font-mono text-slate-800 outline-none focus:border-indigo-500"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setImportOpen(false)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-600 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={importing || !jsonText.trim()}
              onClick={handleImportJson}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
            >
              {importing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              Salvar Mapa
            </button>
          </div>
        </div>
      )}

      {/* Visualizador da Árvore de Decisão / Mapa Mental */}
      {!funnelMap || levels.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 py-10 px-6 text-center space-y-2">
          <GitBranch className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">
            Nenhum Mapa Mental salvo para este funil ainda
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Clique em <strong>Copiar Comando MCP</strong> e cole no Antigravity ou Claude Code para mapear
            todas as etapas automaticamente, ou use <strong>Importar JSON</strong>.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-slate-900">{funnelMap.title}</h4>
              {funnelMap.summary && (
                <p className="text-xs text-slate-600 mt-0.5">{funnelMap.summary}</p>
              )}
            </div>
            {funnelMap.updated_at && (
              <span className="text-[11px] text-slate-400">
                Atualizado em {formatDateTimeBR(funnelMap.updated_at)} ({funnelMap.generated_by || "MCP"})
              </span>
            )}
          </div>

          {/* Grafo Hierárquico em Níveis */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 overflow-x-auto">
            {levels.map((levelNodes, lvlIdx) => (
              <div key={lvlIdx} className="space-y-2.5">
                {lvlIdx > 0 && (
                  <div className="flex justify-center">
                    <ArrowDown className="w-4 h-4 text-slate-400" />
                  </div>
                )}
                <div className="flex flex-wrap items-stretch justify-center gap-3">
                  {levelNodes.map((node) => {
                    const style = NODE_STYLE[node.type] || NODE_STYLE.other;
                    const isSelected = selectedNode?.id === node.id;
                    return (
                      <button
                        key={node.id}
                        type="button"
                        onClick={() => setSelectedId(node.id)}
                        className={`text-left rounded-xl border-2 bg-white p-3 min-w-[200px] max-w-[260px] shadow-sm transition-all cursor-pointer ${
                          isSelected
                            ? `${style.border} ring-2 ring-indigo-500/30 shadow-md`
                            : "border-slate-200 hover:border-slate-300"
                        }`}
                      >
                        {node.branch_label && (
                          <span className="block text-[10px] font-medium text-slate-400 mb-1">
                            ↳ {node.branch_label}
                          </span>
                        )}
                        <div className="flex items-center justify-between gap-1.5">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${style.badge}`}>
                            {style.label}
                          </span>
                          {node.price && (
                            <span className="text-[11px] font-bold text-emerald-700">
                              {node.price}
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-semibold text-slate-900 mt-1.5 line-clamp-2">
                          {node.title}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Raio-X Detalhado da Etapa Selecionada */}
          {selectedNode && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                      (NODE_STYLE[selectedNode.type] || NODE_STYLE.other).badge
                    }`}
                  >
                    {(NODE_STYLE[selectedNode.type] || NODE_STYLE.other).label}
                  </span>
                  <h5 className="text-sm font-bold text-slate-900">{selectedNode.title}</h5>
                  {selectedNode.price && (
                    <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
                      {selectedNode.price}
                    </span>
                  )}
                </div>
                {selectedNode.url && (
                  <a
                    href={selectedNode.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
                  >
                    Abrir página <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              {selectedNode.summary && (
                <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                  {selectedNode.summary}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {selectedNode.triggers && selectedNode.triggers.length > 0 && (
                  <div className="rounded-lg bg-purple-50/50 border border-purple-100 p-3">
                    <span className="text-[11px] font-semibold text-purple-800 inline-flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" /> Gatilhos Mentais
                    </span>
                    <ul className="mt-1.5 space-y-1 text-xs text-slate-700 list-disc list-inside">
                      {selectedNode.triggers.map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {selectedNode.objections && selectedNode.objections.length > 0 && (
                  <div className="rounded-lg bg-amber-50/50 border border-amber-100 p-3">
                    <span className="text-[11px] font-semibold text-amber-800 inline-flex items-center gap-1">
                      <ShieldAlert className="w-3.5 h-3.5" /> Objeções Trabalhadas
                    </span>
                    <ul className="mt-1.5 space-y-1 text-xs text-slate-700 list-disc list-inside">
                      {selectedNode.objections.map((o, i) => (
                        <li key={i}>{o}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {selectedNode.modeling_tip && (
                <div className="rounded-lg bg-emerald-50/60 border border-emerald-200/70 p-3 text-xs text-emerald-950">
                  <span className="font-semibold inline-flex items-center gap-1 text-emerald-800">
                    <Lightbulb className="w-3.5 h-3.5" /> Como Modelar:
                  </span>{" "}
                  {selectedNode.modeling_tip}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
