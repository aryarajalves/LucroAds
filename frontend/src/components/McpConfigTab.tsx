import React, { useCallback, useEffect, useState } from "react";
import {
  Ban,
  Bot,
  Check,
  Copy,
  KeyRound,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";

import { apiRequest, formatDateTimeBR } from "../lib/api";
import { PaginatedResponse } from "../types/api";
import { ConfirmModal } from "./ConfirmModal";
import { McpCreateTokenModal, McpScopeDef } from "./McpCreateTokenModal";
import { useToast } from "./ToastProvider";

interface McpInfoResponse {
  mcp_url: string;
  protocol: string;
  auth_header: string;
  scopes: McpScopeDef[];
  client_config_example: Record<string, unknown>;
}

interface McpTokenItem {
  id: number;
  name: string;
  token_prefix: string;
  scopes: string[];
  is_active: boolean;
  is_expired: boolean;
  status: "active" | "expired" | "revoked";
  expires_at: string | null;
  last_used_at: string | null;
  created_at: string | null;
}

const SCOPE_SHORT_LABELS: Record<string, { label: string; cls: string }> = {
  read_summary: { label: "Resumo", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  read_meta: { label: "Meta Ads", cls: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  read_organic: { label: "Orgânico", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  write_meta: { label: "Escrita Meta", cls: "bg-amber-50 text-amber-800 border-amber-200" },
};

export const McpConfigTab: React.FC = () => {
  const { showToast } = useToast();
  const [info, setInfo] = useState<McpInfoResponse | null>(null);
  const [tokens, setTokens] = useState<McpTokenItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<McpTokenItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [revokingId, setRevokingId] = useState<number | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [infoRes, tokensRes] = await Promise.all([
        apiRequest<McpInfoResponse>("/api/mcp/info"),
        apiRequest<PaginatedResponse<McpTokenItem>>("/api/mcp/tokens?page=1&limit=50"),
      ]);
      setInfo(infoRes);
      setTokens(tokensRes.items);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao carregar configurações MCP.", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const copyText = async (text: string, type: "url" | "json") => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === "url") {
        setCopiedUrl(true);
        setTimeout(() => setCopiedUrl(false), 2000);
      } else {
        setCopiedJson(true);
        setTimeout(() => setCopiedJson(false), 2000);
      }
      showToast("Copiado para a área de transferência!", "success");
    } catch {
      showToast("Não foi possível copiar automaticamente.", "error");
    }
  };

  const handleRevoke = async (token: McpTokenItem) => {
    setRevokingId(token.id);
    try {
      await apiRequest(`/api/mcp/tokens/${token.id}/revoke`, { method: "PATCH" });
      showToast(`Token "${token.name}" revogado.`, "success");
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao revogar token.", "error");
    } finally {
      setRevokingId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/mcp/tokens/${deleteTarget.id}`, { method: "DELETE" });
      showToast(`Token "${deleteTarget.name}" excluído.`, "success");
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao excluir token.", "error");
    } finally {
      setDeleting(false);
    }
  };

  if (loading && !info) {
    return (
      <div className="flex items-center justify-center py-16 text-slate-400 gap-2">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span className="text-sm">Carregando configurações do MCP...</span>
      </div>
    );
  }

  const jsonSnippet = info ? JSON.stringify(info.client_config_example, null, 2) : "";

  return (
    <div className="space-y-5">
      {/* Card 1: Endpoint e Autenticação */}
      <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Bot className="w-5 h-5 text-blue-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Servidor MCP do LucroAds
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Conecte agentes de IA (Antigravity, Cursor, Claude, n8n) diretamente às métricas e
              controles do LucroAds via <strong>{info?.protocol}</strong>.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <span className="text-xs font-medium text-slate-600">URL do Servidor MCP</span>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              readOnly
              value={info?.mcp_url || ""}
              className="flex-1 min-w-[220px] rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-700"
            />
            <button
              type="button"
              onClick={() => info && copyText(info.mcp_url, "url")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
            >
              {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedUrl ? "Copiado" : "Copiar URL"}
            </button>
          </div>
          <p className="text-[11px] text-slate-500">
            Autenticação: envie o cabeçalho{" "}
            <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
              {info?.auth_header}
            </code>
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">
              Exemplo de configuração (Antigravity / Cursor / Claude)
            </span>
            <button
              type="button"
              onClick={() => copyText(jsonSnippet, "json")}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-800 cursor-pointer"
            >
              {copiedJson ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedJson ? "Copiado" : "Copiar JSON"}
            </button>
          </div>
          <pre className="rounded-xl bg-slate-900 text-slate-100 p-3.5 text-xs font-mono overflow-x-auto">
            {jsonSnippet}
          </pre>
        </div>
      </div>

      {/* Card 2: Tokens de Autorização */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-semibold text-slate-900">
                Tokens de Autorização MCP ({tokens.length})
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Crie tokens isolados escolhendo exatamente quais permissões cada agente terá.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Novo Token MCP
          </button>
        </div>

        {tokens.length === 0 ? (
          <div className="p-8 text-center">
            <KeyRound className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-600">Nenhum token MCP criado ainda.</p>
            <p className="text-xs text-slate-400 mt-1">
              Clique em <strong>Novo Token MCP</strong> para gerar uma chave com permissões
              personalizadas.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-2.5">Nome / Prefixo</th>
                  <th className="px-4 py-2.5">Permissões</th>
                  <th className="px-4 py-2.5">Status / Validade</th>
                  <th className="px-4 py-2.5">Último Uso</th>
                  <th className="px-4 py-2.5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {tokens.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">{t.name}</div>
                      <code className="text-[11px] text-slate-400">{t.token_prefix}</code>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {t.scopes.map((sc) => {
                          const meta = SCOPE_SHORT_LABELS[sc] || {
                            label: sc,
                            cls: "bg-slate-100 text-slate-600 border-slate-200",
                          };
                          return (
                            <span
                              key={sc}
                              className={`px-2 py-0.5 rounded-md border text-[11px] font-medium ${meta.cls}`}
                            >
                              {meta.label}
                            </span>
                          );
                        })}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {t.status === "active" ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                          Ativo
                        </span>
                      ) : t.status === "expired" ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 font-medium">
                          Expirado
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 border border-slate-200 font-medium">
                          Revogado
                        </span>
                      )}
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {t.expires_at ? `Expira: ${formatDateTimeBR(t.expires_at)}` : "Sem expiração"}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                      {t.last_used_at ? formatDateTimeBR(t.last_used_at) : "Nunca usado"}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {t.status === "active" && (
                          <button
                            type="button"
                            disabled={revokingId === t.id}
                            onClick={() => handleRevoke(t)}
                            title="Revogar token"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 font-medium disabled:opacity-50 cursor-pointer"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            Revogar
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(t)}
                          title="Excluir token"
                          aria-label={`Excluir token ${t.name}`}
                          className="p-1.5 rounded-md border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <McpCreateTokenModal
        isOpen={createOpen}
        scopes={info?.scopes || []}
        onClose={() => setCreateOpen(false)}
        onCreated={loadData}
      />

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Excluir token MCP"
        description={`Tem certeza que deseja excluir permanentemente o token "${deleteTarget?.name || ""}"? Qualquer agente conectado com ele perderá acesso imediatamente.`}
        confirmLabel="Excluir token"
        cancelLabel="Cancelar"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => !deleting && setDeleteTarget(null)}
      />
    </div>
  );
};
