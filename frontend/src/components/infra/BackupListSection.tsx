import React from "react";
import {
  Database,
  Download,
  FileArchive,
  Loader2,
  Pencil,
  Play,
  RotateCcw,
  Trash2,
} from "lucide-react";

import { formatDateTimeBR } from "../../lib/api";
import { BackupRecord, PaginatedResponse } from "../../types/api";
import { SearchableSelect } from "../SearchableSelect";

const TYPE_FILTER_OPTIONS = [
  { value: "all", label: "Todos os tipos" },
  { value: "automatico", label: "Automático" },
  { value: "manual", label: "Manual" },
  { value: "importado", label: "Importado" },
];

const TYPE_BADGE: Record<string, { label: string; cls: string }> = {
  automatico: { label: "Automático", cls: "bg-amber-50 text-amber-700 border border-amber-200" },
  manual: { label: "Manual", cls: "bg-blue-50 text-blue-700 border border-blue-200" },
  importado: { label: "Importado", cls: "bg-emerald-50 text-emerald-700 border border-emerald-200" },
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

interface BackupListSectionProps {
  listData: PaginatedResponse<BackupRecord> | null;
  typeFilter: string;
  loading: boolean;
  runningBackup: boolean;
  onTypeFilterChange: (value: string) => void;
  onRunManualBackup: () => void;
  onDownload: (rec: BackupRecord) => void;
  onRename: (rec: BackupRecord) => void;
  onRestore: (rec: BackupRecord) => void;
  onDelete: (rec: BackupRecord) => void;
}

export const BackupListSection: React.FC<BackupListSectionProps> = ({
  listData,
  typeFilter,
  loading,
  runningBackup,
  onTypeFilterChange,
  onRunManualBackup,
  onDownload,
  onRename,
  onRestore,
  onDelete,
}) => {
  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Database className="w-4 h-4 text-blue-600" />
            <span>Execução de Backup Manual</span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Gere imediatamente um dump compactado (.dump.gz) do banco de dados PostgreSQL e armazene
            com segurança no Backblaze B2 (S3) ou volume local.
          </p>
        </div>
        <button
          type="button"
          onClick={onRunManualBackup}
          disabled={runningBackup}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium shadow-sm disabled:opacity-60"
        >
          {runningBackup ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Play className="w-4 h-4 fill-current" />
          )}
          Fazer Backup Agora
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="text-xs font-medium text-slate-500">Filtrar por tipo:</span>
            <SearchableSelect
              value={typeFilter}
              options={TYPE_FILTER_OPTIONS}
              onChange={onTypeFilterChange}
              className="w-44"
            />
          </div>
          <span className="text-xs text-slate-500">
            {listData?.total ?? 0} backup(s) registrado(s)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3 font-semibold">Arquivo</th>
                <th className="px-4 py-3 font-semibold">Tamanho</th>
                <th className="px-4 py-3 font-semibold">Tipo</th>
                <th className="px-4 py-3 font-semibold">Criado em</th>
                <th className="px-5 py-3 font-semibold text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-slate-400">
                    <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Carregando backups...
                  </td>
                </tr>
              ) : !listData || listData.items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-slate-400">
                    Nenhum backup encontrado. Clique em <strong>Fazer Backup Agora</strong> para
                    gerar o primeiro.
                  </td>
                </tr>
              ) : (
                listData.items.map((rec) => {
                  const badge = TYPE_BADGE[rec.backup_type] || TYPE_BADGE.manual;
                  return (
                    <tr key={rec.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2 font-medium text-blue-600">
                          <FileArchive className="w-4 h-4 shrink-0" />
                          <span className="truncate max-w-sm">{rec.filename}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{formatBytes(rec.size_bytes)}</td>
                      <td className="px-4 py-3">
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {formatDateTimeBR(rec.created_at)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onDownload(rec)}
                            title="Baixar backup"
                            className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRename(rec)}
                            title="Renomear backup"
                            className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRestore(rec)}
                            title="Restaurar backup"
                            className="p-1.5 rounded-lg border border-slate-200 hover:bg-amber-50 hover:text-amber-700 text-slate-600"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(rec)}
                            title="Excluir backup"
                            aria-label={`Excluir backup ${rec.filename}`}
                            className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-600"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
