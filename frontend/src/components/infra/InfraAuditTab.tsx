import React, { useCallback, useEffect, useRef, useState } from "react";
import { Activity, Loader2, Play } from "lucide-react";

import { apiRequest } from "../../lib/api";
import { runUiAuditInIframe } from "../../lib/uiAuditRunner";
import {
  PaginatedResponse,
  SystemAuditRecord,
  UiAuditSectionResult,
} from "../../types/api";
import { ConfirmModal } from "../ConfirmModal";
import { useToast } from "../ToastProvider";
import { AuditHistoryList } from "./AuditHistoryList";
import { AuditProgressModal } from "./AuditProgressModal";
import { AuditReportDetails } from "./AuditReportDetails";

export const InfraAuditTab: React.FC = () => {
  const { showToast } = useToast();
  const [simulateWrite, setSimulateWrite] = useState(true);
  const [runUiSweep, setRunUiSweep] = useState(true);

  const [history, setHistory] = useState<PaginatedResponse<SystemAuditRecord> | null>(null);
  const [selected, setSelected] = useState<SystemAuditRecord | null>(null);
  const [page] = useState(1);
  const [loadingHistory, setLoadingHistory] = useState(true);

  const [issueFilter, setIssueFilter] = useState<"all" | "error" | "warning">("all");
  const [copiedUi, setCopiedUi] = useState(false);
  const [copiedIssues, setCopiedIssues] = useState(false);

  const [running, setRunning] = useState(false);
  const [progressStep, setProgressStep] = useState<1 | 2 | 3>(1);
  const [progressLabel, setProgressLabel] = useState("Executando auditoria de backend e SQL...");
  const [liveSections, setLiveSections] = useState<UiAuditSectionResult[]>([]);

  const [deleteTarget, setDeleteTarget] = useState<SystemAuditRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const issuesRef = useRef<HTMLDivElement | null>(null);

  const loadHistory = useCallback(
    async (selectFirst = false) => {
      setLoadingHistory(true);
      try {
        const res = await apiRequest<PaginatedResponse<SystemAuditRecord>>(
          `/api/system-audit/history?page=${page}&limit=10`
        );
        setHistory(res);
        if (selectFirst || (!selected && res.items.length > 0)) {
          setSelected(res.items[0] || null);
        }
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : "Erro ao carregar histórico de auditorias.",
          "error"
        );
      } finally {
        setLoadingHistory(false);
      }
    },
    [page, selected, showToast]
  );

  useEffect(() => {
    loadHistory(false);
  }, [page]);

  const handleRunAudit = async () => {
    setRunning(true);
    setLiveSections([]);
    setProgressStep(1);
    setProgressLabel("Executando auditoria de backend, SQL e integrações...");

    try {
      let record = await apiRequest<SystemAuditRecord>("/api/system-audit/run", {
        method: "POST",
        body: JSON.stringify({ simulate_db_write: simulateWrite }),
      });

      if (runUiSweep) {
        setProgressStep(2);
        setProgressLabel("Varrendo telas e botões da barra lateral em segundo plano...");
        const uiReport = await runUiAuditInIframe((sec) => {
          setLiveSections((prev) => [...prev, sec]);
        });

        setProgressStep(3);
        setProgressLabel("Salvando relatório completo...");
        record = await apiRequest<SystemAuditRecord>(
          `/api/system-audit/history/${record.id}/ui-audit`,
          {
            method: "PATCH",
            body: JSON.stringify(uiReport),
          }
        );
      }

      setSelected(record);
      showToast("Auditoria concluída com sucesso!", "success");
      await loadHistory(true);

      if (record.error_count > 0) {
        window.setTimeout(() => {
          issuesRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 150);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao executar auditoria.", "error");
    } finally {
      setRunning(false);
    }
  };

  const handleCopyUiReport = async () => {
    const ui = selected?.perf_metrics_json?.ui_audit;
    if (!ui) return;

    const allErrors: string[] = [];
    ui.sections.forEach((s) => {
      s.errors.forEach((e) => allErrors.push(`- [${s.label}] ${e}`));
    });

    const lines = [
      `RELATÓRIO DE AUDITORIA DE TELAS & BOTÕES (#${selected?.id})`,
      `Resumo: ${ui.ok_sections}/${ui.total_sections} telas OK · ${ui.total_buttons_tested} botões testados · ${(ui.duration_ms / 1000).toFixed(1)}s`,
      "",
      allErrors.length > 0 ? "ERROS ENCONTRADOS:" : "ERROS ENCONTRADOS: Nenhum",
      ...allErrors,
      "",
      "DETALHAMENTO POR SEÇÃO:",
      ...ui.sections.map(
        (s) => `- ${s.label}: ${s.status.toUpperCase()} (${s.buttons_tested} botões · ${s.duration_ms} ms)`
      ),
    ];

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedUi(true);
      showToast("Relatório de telas copiado!", "success");
      window.setTimeout(() => setCopiedUi(false), 2000);
    } catch {
      showToast("Não foi possível copiar o relatório.", "error");
    }
  };

  const handleCopyIssues = async () => {
    const filteredIssues = (selected?.issues_json || []).filter((i) =>
      issueFilter === "all" ? true : i.severity === issueFilter
    );
    if (filteredIssues.length === 0) {
      showToast("Nenhum problema para copiar.", "error");
      return;
    }
    const text = filteredIssues
      .map(
        (i, idx) =>
          `${idx + 1}. [${i.severity.toUpperCase()}] (${i.category} / ${i.section})\n   Problema: ${i.message}\n   Como resolver: ${i.recommendation}`
      )
      .join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIssues(true);
      showToast("Problemas copiados para a área de transferência!", "success");
      window.setTimeout(() => setCopiedIssues(false), 2000);
    } catch {
      showToast("Não foi possível copiar os problemas.", "error");
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/system-audit/history/${deleteTarget.id}`, { method: "DELETE" });
      showToast(`Auditoria #${deleteTarget.id} excluída!`, "success");
      if (selected?.id === deleteTarget.id) setSelected(null);
      setDeleteTarget(null);
      loadHistory(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao excluir auditoria.", "error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Activity className="w-5 h-5 text-emerald-600" />
              <span>Auditoria de Integridade &amp; Velocidade</span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Verifica consultas SQL, latência dos módulos, integrações, escrita com rollback e
              telas/botões da barra lateral.
            </p>
          </div>

          <button
            type="button"
            data-audit-ignore="true"
            onClick={handleRunAudit}
            disabled={running}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium shadow-sm disabled:opacity-60"
          >
            {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            Executar Auditoria Agora
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-5 pt-2 border-t border-slate-100 text-xs text-slate-700">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={simulateWrite}
              onChange={(e) => setSimulateWrite(e.target.checked)}
              className="rounded border-slate-300 text-blue-600"
            />
            <span>Simular escrita segura com rollback no banco</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={runUiSweep}
              onChange={(e) => setRunUiSweep(e.target.checked)}
              className="rounded border-slate-300 text-blue-600"
            />
            <span>Testar telas e botões da barra lateral</span>
          </label>
        </div>
      </div>

      {selected && (
        <AuditReportDetails
          selected={selected}
          issueFilter={issueFilter}
          copiedUi={copiedUi}
          copiedIssues={copiedIssues}
          issuesRef={issuesRef}
          onIssueFilterChange={setIssueFilter}
          onCopyUiReport={handleCopyUiReport}
          onCopyIssues={handleCopyIssues}
        />
      )}

      <AuditHistoryList
        history={history}
        selectedId={selected?.id ?? null}
        loading={loadingHistory}
        onRefresh={() => loadHistory(false)}
        onSelect={setSelected}
        onDelete={setDeleteTarget}
      />

      <AuditProgressModal
        isOpen={running}
        step={progressStep}
        stepLabel={progressLabel}
        sections={liveSections}
      />

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Excluir registro de auditoria"
        description={`Tem certeza que deseja excluir a auditoria #${deleteTarget?.id ?? ""} do histórico? Esta ação não pode ser desfeita.`}
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
