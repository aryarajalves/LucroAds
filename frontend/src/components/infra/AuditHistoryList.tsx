import React from "react";
import { Loader2, RefreshCw, Trash2 } from "lucide-react";

import { PaginatedResponse, SystemAuditRecord } from "../../types/api";
import { auditStatusMeta } from "./AuditReportDetails";

interface AuditHistoryListProps {
  history: PaginatedResponse<SystemAuditRecord> | null;
  selectedId: number | null;
  loading: boolean;
  onRefresh: () => void;
  onSelect: (item: SystemAuditRecord) => void;
  onDelete: (item: SystemAuditRecord) => void;
}

export const AuditHistoryList: React.FC<AuditHistoryListProps> = ({
  history,
  selectedId,
  loading,
  onRefresh,
  onSelect,
  onDelete,
}) => {
  return (
    <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-slate-900">
          Histórico de Auditorias ({history?.total ?? 0})
        </h3>
        <button
          type="button"
          data-audit-ignore="true"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Atualizar
        </button>
      </div>

      {loading ? (
        <div className="py-8 text-center text-slate-400 text-xs">
          <Loader2 className="w-4 h-4 animate-spin inline mr-2" /> Carregando histórico...
        </div>
      ) : !history || history.items.length === 0 ? (
        <p className="py-6 text-center text-xs text-slate-400">
          Nenhuma auditoria executada ainda. Clique em <strong>Executar Auditoria Agora</strong>.
        </p>
      ) : (
        <div className="space-y-2">
          {history.items.map((item) => {
            const sm = auditStatusMeta(item.status);
            const isSelected = selectedId === item.id;
            return (
              <div
                key={item.id}
                onClick={() => onSelect(item)}
                className={`rounded-xl border px-4 py-3 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                  isSelected
                    ? "border-emerald-400 bg-emerald-50/30"
                    : "border-slate-200 hover:bg-slate-50"
                }`}
              >
                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  <span className={`px-2.5 py-0.5 rounded-full font-semibold ${sm.cls}`}>
                    {sm.label}
                  </span>
                  <span className="font-semibold text-slate-800">
                    #{item.id} · {item.trigger_type === "manual" ? "Manual" : "Agendada"}
                  </span>
                  <span className="text-slate-500">
                    {item.total_sql_queries} queries · {item.duration_ms.toFixed(1)} ms
                  </span>
                </div>
                <button
                  type="button"
                  data-audit-ignore="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(item);
                  }}
                  aria-label={`Excluir auditoria ${item.id}`}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
