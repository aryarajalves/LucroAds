import React, { useCallback, useEffect, useState } from "react";
import {
  Calendar,
  Clock,
  Cloud,
  CloudUpload,
  Database,
  HardDrive,
  Loader2,
} from "lucide-react";

import { apiRequest, formatDateTimeBR, getStoredToken } from "../../lib/api";
import { BackupOverview, BackupRecord, PaginatedResponse } from "../../types/api";
import { ConfirmModal } from "../ConfirmModal";
import { Modal } from "../Modal";
import { useToast } from "../ToastProvider";
import { BackupImportSection } from "./BackupImportSection";
import { BackupListSection } from "./BackupListSection";
import { BackupScheduleSection } from "./BackupScheduleSection";

type BackupSubTab = "list" | "schedule" | "import";

export const InfraBackupTab: React.FC = () => {
  const { showToast } = useToast();
  const [subTab, setSubTab] = useState<BackupSubTab>("list");
  const [overview, setOverview] = useState<BackupOverview | null>(null);
  const [listData, setListData] = useState<PaginatedResponse<BackupRecord> | null>(null);
  const [typeFilter, setTypeFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [runningBackup, setRunningBackup] = useState(false);

  const [enabled, setEnabled] = useState(true);
  const [intervalHours, setIntervalHours] = useState("6");
  const [s3Prefix, setS3Prefix] = useState("utmfy/backups/");
  const [maxRetention, setMaxRetention] = useState("30");
  const [savingSettings, setSavingSettings] = useState(false);

  const [uploading, setUploading] = useState(false);

  const [renameTarget, setRenameTarget] = useState<BackupRecord | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renaming, setRenaming] = useState(false);

  const [restoreTarget, setRestoreTarget] = useState<BackupRecord | null>(null);
  const [restoring, setRestoring] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<BackupRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), limit: "20" });
      if (typeFilter !== "all") params.set("backup_type", typeFilter);

      const [ov, list] = await Promise.all([
        apiRequest<BackupOverview>("/api/backups/overview"),
        apiRequest<PaginatedResponse<BackupRecord>>(`/api/backups?${params.toString()}`),
      ]);
      setOverview(ov);
      setListData(list);
      setEnabled(ov.settings.enabled);
      setIntervalHours(String(ov.settings.interval_hours));
      setS3Prefix(ov.settings.s3_prefix);
      setMaxRetention(String(ov.settings.max_retention));
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao carregar backups.", "error");
    } finally {
      setLoading(false);
    }
  }, [page, typeFilter, showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleRunManualBackup = async () => {
    setRunningBackup(true);
    try {
      const created = await apiRequest<BackupRecord>("/api/backups/run", { method: "POST" });
      showToast(`Backup "${created.filename}" gerado com sucesso!`, "success");
      loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao gerar backup.", "error");
    } finally {
      setRunningBackup(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await apiRequest("/api/backups/settings", {
        method: "PUT",
        body: JSON.stringify({
          enabled,
          interval_hours: parseInt(intervalHours, 10) || 6,
          s3_prefix: s3Prefix.trim() || "utmfy/backups/",
          max_retention: Math.max(1, parseInt(maxRetention, 10) || 30),
        }),
      });
      showToast("Agendamento de backup salvo com sucesso!", "success");
      loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao salvar agendamento.", "error");
    } finally {
      setSavingSettings(false);
    }
  };

  const handleUploadFile = async (file: File | null | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const apiBase = (import.meta.env.VITE_API_URL || "http://localhost:8042").replace(/\/$/, "");
      const formData = new FormData();
      formData.append("file", file);
      const token = getStoredToken();
      const res = await fetch(`${apiBase}/api/backups/import`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: formData,
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(body?.detail || `Erro ao importar arquivo (${res.status})`);
      }
      showToast(`Backup "${body.filename}" importado com sucesso!`, "success");
      setSubTab("list");
      loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao importar backup.", "error");
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (rec: BackupRecord) => {
    try {
      const apiBase = (import.meta.env.VITE_API_URL || "http://localhost:8042").replace(/\/$/, "");
      const token = getStoredToken();
      const res = await fetch(`${apiBase}/api/backups/${rec.id}/download`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) throw new Error("Falha ao baixar arquivo de backup.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = rec.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast("Download iniciado!", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao baixar backup.", "error");
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget) return;
    setRenaming(true);
    try {
      await apiRequest(`/api/backups/${renameTarget.id}/rename`, {
        method: "PATCH",
        body: JSON.stringify({ filename: renameValue.trim() }),
      });
      showToast("Backup renomeado com sucesso!", "success");
      setRenameTarget(null);
      loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao renomear backup.", "error");
    } finally {
      setRenaming(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreTarget) return;
    setRestoring(true);
    try {
      await apiRequest(`/api/backups/${restoreTarget.id}/restore`, { method: "POST" });
      showToast(`Backup "${restoreTarget.filename}" restaurado com sucesso!`, "success");
      setRestoreTarget(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao restaurar backup.", "error");
    } finally {
      setRestoring(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/backups/${deleteTarget.id}`, { method: "DELETE" });
      showToast("Backup excluído com sucesso!", "success");
      setDeleteTarget(null);
      loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao excluir backup.", "error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Backup Automático</h2>
        <p className="text-xs text-slate-500">
          Gerenciamento e sincronização dos backups do PostgreSQL com o Backblaze B2 (S3).
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200/80 p-4 flex items-center gap-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-slate-500">Último Backup</p>
            <p className="text-sm font-bold text-slate-900">
              {overview?.last_backup_at ? formatDateTimeBR(overview.last_backup_at) : "Nenhum ainda"}
            </p>
            <p className="text-[11px] text-slate-400 truncate">
              {overview?.last_backup_filename || "Execute um backup manual"}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-4 flex items-center gap-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Calendar className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-slate-500">Próximo Backup</p>
            <p className="text-sm font-bold text-slate-900">
              {overview?.next_backup_at ? formatDateTimeBR(overview.next_backup_at) : "Desativado"}
            </p>
            <p className="text-[11px] text-slate-400">
              {overview?.settings.enabled ? `A cada ${overview.interval_hours} hora(s)` : "Rotina pausada"}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-4 flex items-center gap-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <HardDrive className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-slate-500">Retenção no S3 / B2</p>
            <p className="text-sm font-bold text-slate-900">
              {overview?.total_backups ?? 0} / máx {overview?.max_retention ?? 30}
            </p>
            <p className="text-[11px] text-slate-400">
              {(overview?.total_size_mb ?? 0).toFixed(2)} MB utilizados
            </p>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-4 flex items-center gap-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              overview?.b2_connected
                ? "bg-emerald-50 text-emerald-600"
                : "bg-slate-100 text-slate-500"
            }`}
          >
            <Cloud className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-slate-500">Backblaze B2 (Nuvem)</p>
            <p className="text-sm font-bold text-slate-900">
              {overview?.b2_connected ? "Conectado" : "Modo Local"}
            </p>
            <p className="text-[11px] text-slate-400 truncate">
              {overview?.b2_connected ? "Sincronização em nuvem ativa" : "Preencha B2_* no backend/.env"}
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        {(
          [
            { key: "list", label: "Backups no S3", icon: Database },
            { key: "schedule", label: "Agendamento Automático", icon: Calendar },
            { key: "import", label: "Importar Backup Externo", icon: CloudUpload },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setSubTab(tab.key)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-colors ${
                active
                  ? "bg-blue-50 text-blue-700 border-blue-200 shadow-sm"
                  : "bg-white text-slate-600 border-transparent hover:bg-slate-100"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {subTab === "list" && (
        <BackupListSection
          listData={listData}
          typeFilter={typeFilter}
          loading={loading}
          runningBackup={runningBackup}
          onTypeFilterChange={(v) => {
            setTypeFilter(v);
            setPage(1);
          }}
          onRunManualBackup={handleRunManualBackup}
          onDownload={handleDownload}
          onRename={(rec) => {
            setRenameTarget(rec);
            setRenameValue(rec.filename);
          }}
          onRestore={setRestoreTarget}
          onDelete={setDeleteTarget}
        />
      )}

      {subTab === "schedule" && (
        <BackupScheduleSection
          enabled={enabled}
          intervalHours={intervalHours}
          s3Prefix={s3Prefix}
          maxRetention={maxRetention}
          savingSettings={savingSettings}
          onToggleEnabled={() => setEnabled((prev) => !prev)}
          onIntervalChange={setIntervalHours}
          onS3PrefixChange={setS3Prefix}
          onMaxRetentionChange={setMaxRetention}
          onSubmit={handleSaveSettings}
        />
      )}

      {subTab === "import" && (
        <BackupImportSection uploading={uploading} onUploadFile={handleUploadFile} />
      )}

      <Modal isOpen={Boolean(renameTarget)} title="Renomear Backup" onClose={() => setRenameTarget(null)}>
        <form onSubmit={handleRenameSubmit} autoComplete="off" className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Novo nome do arquivo</label>
            <input
              type="text"
              name="backup_rename_field"
              autoComplete="off"
              required
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRenameTarget(null)}
              className="px-4 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={renaming}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-60"
            >
              {renaming && <Loader2 className="w-4 h-4 animate-spin" />}
              Salvar
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        isOpen={Boolean(restoreTarget)}
        title="Restaurar banco de dados"
        description={`Atenção: restaurar "${restoreTarget?.filename ?? ""}" sobrescreverá os dados atuais do banco PostgreSQL. Deseja continuar?`}
        confirmLabel="Restaurar agora"
        loading={restoring}
        onConfirm={handleConfirmRestore}
        onCancel={() => setRestoreTarget(null)}
      />

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Excluir backup"
        description={`Tem certeza que deseja excluir permanentemente o backup "${deleteTarget?.filename ?? ""}"? Esta ação não pode ser desfeita.`}
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
