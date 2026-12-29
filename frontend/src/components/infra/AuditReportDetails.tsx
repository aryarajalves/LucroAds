import React from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Database,
  LayoutGrid,
} from "lucide-react";

import { SystemAuditRecord } from "../../types/api";

export function auditStatusMeta(status: string): { label: string; cls: string; textCls: string } {
  if (status === "critical" || status === "error") {
    return {
      label: "Crítico",
      cls: "bg-red-50 text-red-700 border border-red-200",
      textCls: "text-red-600",
    };
  }
  if (status === "warning") {
    return {
      label: "Avisos",
      cls: "bg-amber-50 text-amber-700 border border-amber-200",
      textCls: "text-amber-600",
    };
  }
  return {
    label: "Saudável",
    cls: "bg-emerald-50 text-emerald-700 border border-emerald-200",
    textCls: "text-emerald-600",
  };
}

interface AuditReportDetailsProps {
  selected: SystemAuditRecord;
  issueFilter: "all" | "error" | "warning";
  copiedUi: boolean;
  copiedIssues: boolean;
  issuesRef: React.RefObject<HTMLDivElement>;
  onIssueFilterChange: (filter: "all" | "error" | "warning") => void;
  onCopyUiReport: () => void;
  onCopyIssues: () => void;
}

export const AuditReportDetails: React.FC<AuditReportDetailsProps> = ({
  selected,
  issueFilter,
  copiedUi,
  copiedIssues,
  issuesRef,
  onIssueFilterChange,
  onCopyUiReport,
  onCopyIssues,
}) => {
  const perf = selected.perf_metrics_json;
  const modules = perf?.modules || [];
  const checklist = perf?.checklist || [];
  const integrations = perf?.integrations || [];
  const uiAudit = perf?.ui_audit || null;
  const sim = perf?.simulation;
  const stMeta = auditStatusMeta(selected.status || "ok");

  const filteredIssues = (selected.issues_json || []).filter((i) => {
    if (issueFilter === "all") return true;
    return i.severity === issueFilter;
  });

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <p className="text-xs text-slate-500">Status Geral</p>
          <div className={`mt-2 flex items-center gap-2 text-xl font-bold ${stMeta.textCls}`}>
            <CheckCircle2 className="w-5 h-5" />
            <span>{stMeta.label}</span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Auditoria #{selected.id} · Plataforma inteira
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <p className="text-xs text-slate-500">Módulos Saudáveis</p>
          <div className="mt-2 text-xl font-bold text-slate-900">
            {modules.filter((m) => m.status !== "slow").length} / {modules.length}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {selected.error_count} erro(s) · {selected.warning_count} aviso(s)
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <p className="text-xs text-slate-500">Velocidade no Banco</p>
          <div className="mt-2 flex items-center gap-1.5 text-xl font-bold text-emerald-600">
            <Database className="w-5 h-5" />
            <span>{selected.avg_db_query_ms.toFixed(2)} ms</span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Máx: {selected.max_db_query_ms.toFixed(2)} ms · {selected.total_sql_queries} queries SQL
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <p className="text-xs text-slate-500">Simulação de Escrita</p>
          <div className="mt-2 flex items-center gap-1.5 text-xl font-bold text-emerald-600">
            <Clock className="w-5 h-5" />
            <span>
              {sim?.ran
                ? sim.ok
                  ? `OK (${sim.duration_ms.toFixed(2)} ms)`
                  : "Falhou"
                : "Não executada"}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Duração total: {selected.duration_ms.toFixed(1)} ms
          </p>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-900">Velocidade de Carregamento por Módulo</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3 font-semibold">Módulo</th>
                <th className="px-4 py-3 font-semibold">Volume / Detalhe</th>
                <th className="px-4 py-3 font-semibold">Tempo Banco</th>
                <th className="px-4 py-3 font-semibold">Queries SQL</th>
                <th className="px-5 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {modules.map((m) => (
                <tr key={m.module} className="hover:bg-slate-50/60">
                  <td className="px-5 py-3 font-semibold text-slate-800">{m.module}</td>
                  <td className="px-4 py-3 text-slate-500">{m.detail}</td>
                  <td className="px-4 py-3 font-semibold text-slate-800">
                    {m.db_time_ms.toFixed(2)} ms
                  </td>
                  <td className="px-4 py-3 text-slate-600">{m.sql_queries}</td>
                  <td className="px-5 py-3">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                        m.status === "slow"
                          ? "bg-red-50 text-red-700"
                          : m.status === "attention"
                            ? "bg-amber-50 text-amber-700"
                            : "bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {m.status === "slow" ? "Lento" : m.status === "attention" ? "Atenção" : "Rápido"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
        <h3 className="text-sm font-bold text-slate-900">
          Checklist de Verificações Executadas ({checklist.length})
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {checklist.map((item) => (
            <div
              key={item.key}
              className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 flex items-start gap-2.5"
            >
              {item.status === "error" ? (
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              ) : item.status === "warning" ? (
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-800">{item.label}</p>
                <p className="text-[11px] text-slate-500 mt-0.5">{item.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
        <h3 className="text-sm font-bold text-slate-900">Saúde das Integrações &amp; Plataforma</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {integrations.map((intg) => (
            <div
              key={intg.name}
              className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800">{intg.name}</span>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                    intg.status === "error"
                      ? "bg-red-50 text-red-700"
                      : intg.status === "warning"
                        ? "bg-amber-50 text-amber-700"
                        : "bg-emerald-50 text-emerald-700"
                  }`}
                >
                  {intg.status === "error" ? "Erro" : intg.status === "warning" ? "Aviso" : "OK"}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">{intg.detail}</p>
            </div>
          ))}
        </div>
      </div>

      {uiAudit && (
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <LayoutGrid className="w-4 h-4 text-emerald-600" />
              <span>Auditoria de Telas &amp; Botões da Barra Lateral</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-500">
                {uiAudit.ok_sections}/{uiAudit.total_sections} telas OK ·{" "}
                {uiAudit.total_buttons_tested} botões testados ·{" "}
                {(uiAudit.duration_ms / 1000).toFixed(1)}s
              </span>
              <button
                type="button"
                data-audit-ignore="true"
                onClick={onCopyUiReport}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700"
              >
                {copiedUi ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedUi ? "Copiado!" : "Copiar Relatório"}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3 font-semibold">Seção (Barra Lateral)</th>
                  <th className="px-4 py-3 font-semibold">Botões Testados</th>
                  <th className="px-4 py-3 font-semibold">Tempo</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {uiAudit.sections.map((sec) => (
                  <tr key={sec.section_id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3">
                      <div className="font-semibold text-slate-800">{sec.label}</div>
                      {sec.errors.length > 0 && (
                        <ul className="mt-1 space-y-0.5 text-xs text-red-600">
                          {sec.errors.map((e, i) => (
                            <li key={i}>• {e}</li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{sec.buttons_tested}</td>
                    <td className="px-4 py-3 font-medium text-slate-800">{sec.duration_ms} ms</td>
                    <td className="px-5 py-3">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          sec.status === "ok"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-red-50 text-red-700"
                        }`}
                      >
                        {sec.status === "ok" ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <AlertCircle className="w-3.5 h-3.5" />
                        )}
                        {sec.status === "ok" ? "OK" : "Erro"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div
        ref={issuesRef}
        className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-slate-900">
            Problemas Detectados ({filteredIssues.length})
          </h3>
          <div className="flex items-center gap-2">
            {(["all", "error", "warning"] as const).map((f) => (
              <button
                key={f}
                type="button"
                data-audit-ignore="true"
                onClick={() => onIssueFilterChange(f)}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                  issueFilter === f
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {f === "all" ? "Todos" : f === "error" ? "Erros" : "Avisos"}
              </button>
            ))}
            {filteredIssues.length > 0 && (
              <button
                type="button"
                data-audit-ignore="true"
                onClick={onCopyIssues}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700"
              >
                {copiedIssues ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedIssues ? "Copiado!" : "Copiar Problemas"}
              </button>
            )}
          </div>
        </div>

        {filteredIssues.length === 0 ? (
          <p className="py-4 text-center text-sm font-medium text-emerald-600">
            Nenhum problema encontrado nesta auditoria!
          </p>
        ) : (
          <div className="space-y-2.5">
            {filteredIssues.map((issue, idx) => (
              <div
                key={idx}
                className={`rounded-xl border p-3.5 text-xs ${
                  issue.severity === "error"
                    ? "bg-red-50/50 border-red-200"
                    : "bg-amber-50/50 border-amber-200"
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-slate-800">
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] uppercase ${
                      issue.severity === "error"
                        ? "bg-red-600 text-white"
                        : "bg-amber-500 text-white"
                    }`}
                  >
                    {issue.severity === "error" ? "Erro" : "Aviso"}
                  </span>
                  <span>{issue.section}</span>
                </div>
                <p className="mt-1.5 text-slate-700">{issue.message}</p>
                <p className="mt-1 text-slate-500">
                  <strong>Como resolver:</strong> {issue.recommendation}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
};
