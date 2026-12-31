import React, { useCallback, useEffect, useState } from "react";
import {
  FlaskConical,
  History,
  Loader2,
  Pencil,
  Play,
  Plus,
  Trash2,
  Zap,
} from "lucide-react";

import { apiRequest, formatBRL, formatDateTimeBR } from "../lib/api";
import { PaginatedResponse } from "../types/api";
import { AutomationRuleItem, AutomationRuleModal } from "./AutomationRuleModal";
import { ConfirmModal } from "./ConfirmModal";
import { useToast } from "./ToastProvider";

interface AutomationLogItem {
  id: number;
  rule_id: number;
  rule_name: string;
  entity_level: string;
  entity_id: number;
  entity_name: string;
  action_taken: string;
  status: string;
  reason: string;
  error_message: string | null;
  created_at: string | null;
}

interface SimulationResult {
  rule_id: number;
  rule_name: string;
  evaluated_entities: number;
  matched_count: number;
  matches: {
    entity_id: number;
    entity_name: string;
    reason: string;
    would_action: string;
    in_cooldown: boolean;
  }[];
}

const SCOPE_LABELS: Record<string, string> = {
  campaign: "Campanhas",
  adset: "Conjuntos",
  ad: "Anúncios",
};

const WINDOW_LABELS: Record<string, string> = {
  today: "Hoje",
  last_3d: "Últimos 3 dias",
  last_7d: "Últimos 7 dias",
};

function describeCondition(rule: AutomationRuleItem): string {
  if (rule.condition_type === "spend_no_sales") {
    return `Gasto >= ${formatBRL(rule.threshold_spend_cents)} e 0 vendas`;
  }
  if (rule.condition_type === "cpa_above") {
    return `CPA >= ${formatBRL(rule.threshold_cpa_cents)} (mín. ${rule.min_sales_count} vendas)`;
  }
  return `ROAS >= ${rule.threshold_roas.toFixed(2)}x (mín. ${rule.min_sales_count} vendas)`;
}

export const AutomationRulesTab: React.FC = () => {
  const { showToast } = useToast();
  const [rules, setRules] = useState<AutomationRuleItem[]>([]);
  const [logs, setLogs] = useState<AutomationLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<AutomationRuleItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AutomationRuleItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [simulatingId, setSimulatingId] = useState<number | null>(null);
  const [simulation, setSimulation] = useState<SimulationResult | null>(null);
  const [runningNow, setRunningNow] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [rulesRes, logsRes] = await Promise.all([
        apiRequest<PaginatedResponse<AutomationRuleItem>>("/api/automations/rules?page=1&limit=50"),
        apiRequest<PaginatedResponse<AutomationLogItem>>("/api/automations/logs?page=1&limit=30"),
      ]);
      setRules(rulesRes.items);
      setLogs(logsRes.items);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Erro ao carregar regras automáticas.",
        "error"
      );
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleToggle = async (rule: AutomationRuleItem) => {
    setTogglingId(rule.id);
    try {
      await apiRequest(`/api/automations/rules/${rule.id}/toggle`, { method: "PATCH" });
      showToast(
        `Regra "${rule.name}" ${rule.is_active ? "desativada" : "ativada"}.`,
        "success"
      );
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao alternar regra.", "error");
    } finally {
      setTogglingId(null);
    }
  };

  const handleSimulate = async (rule: AutomationRuleItem) => {
    setSimulatingId(rule.id);
    try {
      const res = await apiRequest<SimulationResult>(`/api/automations/rules/${rule.id}/simulate`, {
        method: "POST",
      });
      setSimulation(res);
      showToast(
        `Simulação concluída: ${res.matched_count} de ${res.evaluated_entities} item(ns) atingiriam a regra.`,
        "success"
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao simular regra.", "error");
    } finally {
      setSimulatingId(null);
    }
  };

  const handleRunNow = async () => {
    setRunningNow(true);
    try {
      const res = await apiRequest<{
        rules_evaluated: number;
        total_executed: number;
        total_errors: number;
      }>("/api/automations/run-now", { method: "POST" });
      showToast(
        `Avaliadas ${res.rules_evaluated} regra(s): ${res.total_executed} ação(ões) executada(s).`,
        res.total_errors > 0 ? "error" : "success"
      );
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao executar regras.", "error");
    } finally {
      setRunningNow(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/automations/rules/${deleteTarget.id}`, { method: "DELETE" });
      showToast(`Regra "${deleteTarget.name}" excluída.`, "success");
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao excluir regra.", "error");
    } finally {
      setDeleting(false);
    }
  };

  if (loading && rules.length === 0) {
    return (
      <div className="flex items-center justify-center py-16 text-slate-400 gap-2">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span className="text-sm">Carregando regras automáticas...</span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Cabeçalho e Lista de Regras */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-blue-600" />
              <h2 className="text-sm font-semibold text-slate-900">
                Regras Automáticas — Stop-Loss &amp; Escala ({rules.length})
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Avaliadas automaticamente após cada sincronização da Meta Ads. Somente itens ativos de{" "}
              <strong>Vendas</strong> são avaliados.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={runningNow || rules.length === 0}
              onClick={handleRunNow}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 disabled:opacity-50 cursor-pointer"
            >
              {runningNow ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5 text-emerald-600" />
              )}
              Avaliar agora
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingRule(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Nova Regra
            </button>
          </div>
        </div>

        {rules.length === 0 ? (
          <div className="p-8 text-center">
            <Zap className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-600">
              Nenhuma regra automática cadastrada ainda.
            </p>
            <p className="text-xs text-slate-400 mt-1">
              Crie regras de <strong>Stop-Loss</strong> (ex.: gastar R$ 40 sem vendas) ou{" "}
              <strong>Escala</strong> (ex.: ROAS &gt;= 2.5x) para proteger seu lucro.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Regra / Condição</th>
                  <th className="px-4 py-2.5">Escopo / Janela</th>
                  <th className="px-4 py-2.5">Ação</th>
                  <th className="px-4 py-2.5 text-right">Controles</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {rules.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={r.is_active}
                        disabled={togglingId === r.id}
                        onClick={() => handleToggle(r)}
                        className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${
                          r.is_active ? "bg-emerald-500" : "bg-slate-300"
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                            r.is_active ? "translate-x-4" : "translate-x-1"
                          }`}
                        />
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">{r.name}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {describeCondition(r)} · Cooldown {r.cooldown_minutes}min
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                      <div>{SCOPE_LABELS[r.scope] || r.scope}</div>
                      <div className="text-[11px] text-slate-400">
                        {WINDOW_LABELS[r.date_window] || r.date_window}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {r.action_type === "pause_and_notify" ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-red-50 text-red-700 border border-red-200 font-medium">
                          Pausar + Avisar
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 font-medium">
                          Apenas Avisar
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={simulatingId === r.id}
                          onClick={() => handleSimulate(r)}
                          title="Simular regra sem pausar nem disparar webhook"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-medium disabled:opacity-50 cursor-pointer"
                        >
                          {simulatingId === r.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <FlaskConical className="w-3.5 h-3.5" />
                          )}
                          Simular
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingRule(r);
                            setModalOpen(true);
                          }}
                          aria-label={`Editar regra ${r.name}`}
                          className="p-1.5 rounded-md border border-slate-200 text-slate-500 hover:text-blue-600 hover:bg-blue-50 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(r)}
                          aria-label={`Excluir regra ${r.name}`}
                          className="p-1.5 rounded-md border border-slate-200 text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer"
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

      {/* Resultado da última simulação Dry-Run */}
      {simulation && (
        <div className="bg-indigo-50/60 border border-indigo-200 rounded-xl p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-semibold text-indigo-900">
              Simulação (Dry-Run): {simulation.rule_name} — {simulation.matched_count} atingido(s) de{" "}
              {simulation.evaluated_entities} avaliado(s)
            </div>
            <button
              type="button"
              onClick={() => setSimulation(null)}
              className="text-xs text-indigo-700 hover:underline cursor-pointer"
            >
              Fechar
            </button>
          </div>
          {simulation.matches.length === 0 ? (
            <p className="text-xs text-indigo-700">
              Nenhum item ativo atingiu a condição desta regra neste momento.
            </p>
          ) : (
            <div className="space-y-1.5">
              {simulation.matches.map((m) => (
                <div
                  key={m.entity_id}
                  className="bg-white rounded-lg border border-indigo-100 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <span className="font-semibold text-slate-800">{m.entity_name}</span>
                    <span className="text-slate-500 ml-2">{m.reason}</span>
                  </div>
                  <span className="text-[11px] font-medium text-indigo-700">
                    {m.in_cooldown
                      ? "Em cooldown (ignorado)"
                      : m.would_action === "pause_and_notify"
                        ? "Seria PAUSADO + notificado"
                        : "Seria notificado"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Histórico de Execuções */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2">
          <History className="w-4 h-4 text-slate-500" />
          <h3 className="text-sm font-semibold text-slate-800">
            Histórico de Execuções ({logs.length})
          </h3>
        </div>
        {logs.length === 0 ? (
          <p className="p-6 text-center text-xs text-slate-400">
            Nenhuma regra disparada ainda.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-2.5">Data</th>
                  <th className="px-4 py-2.5">Regra</th>
                  <th className="px-4 py-2.5">Item</th>
                  <th className="px-4 py-2.5">Motivo</th>
                  <th className="px-4 py-2.5">Resultado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {logs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-2.5 whitespace-nowrap text-slate-500">
                      {formatDateTimeBR(l.created_at)}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-slate-800">{l.rule_name}</td>
                    <td className="px-4 py-2.5 text-slate-700">{l.entity_name}</td>
                    <td className="px-4 py-2.5 text-slate-600">{l.reason}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      {l.status === "error" ? (
                        <span
                          title={l.error_message || ""}
                          className="px-2 py-0.5 rounded-md bg-red-50 text-red-700 border border-red-200 font-medium"
                        >
                          Erro
                        </span>
                      ) : l.action_taken === "paused_and_notified" ? (
                        <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-medium">
                          Pausado + Avisado
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                          Notificado
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <AutomationRuleModal
        isOpen={modalOpen}
        editingRule={editingRule}
        onClose={() => setModalOpen(false)}
        onSaved={loadData}
      />

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Excluir regra automática"
        description={`Tem certeza que deseja excluir permanentemente a regra "${deleteTarget?.name || ""}" e seu histórico?`}
        confirmLabel="Excluir regra"
        cancelLabel="Cancelar"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => !deleting && setDeleteTarget(null)}
      />
    </div>
  );
};
