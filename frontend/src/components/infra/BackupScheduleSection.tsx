import React from "react";
import { Loader2, Save } from "lucide-react";

import { SearchableSelect } from "../SearchableSelect";

const FREQUENCY_OPTIONS = [
  { value: "1", label: "A cada 1 hora" },
  { value: "3", label: "A cada 3 horas" },
  { value: "6", label: "A cada 6 horas" },
  { value: "12", label: "A cada 12 horas" },
  { value: "24", label: "A cada 24 horas (Diário)" },
];

interface BackupScheduleSectionProps {
  enabled: boolean;
  intervalHours: string;
  s3Prefix: string;
  maxRetention: string;
  savingSettings: boolean;
  onToggleEnabled: () => void;
  onIntervalChange: (val: string) => void;
  onS3PrefixChange: (val: string) => void;
  onMaxRetentionChange: (val: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const BackupScheduleSection: React.FC<BackupScheduleSectionProps> = ({
  enabled,
  intervalHours,
  s3Prefix,
  maxRetention,
  savingSettings,
  onToggleEnabled,
  onIntervalChange,
  onS3PrefixChange,
  onMaxRetentionChange,
  onSubmit,
}) => {
  return (
    <div className="bg-white rounded-xl border border-slate-200/80 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] max-w-2xl">
      <h3 className="text-base font-bold text-slate-900">Agendamento de Backup Automático</h3>
      <p className="text-xs text-slate-500 mt-0.5">
        Configure a rotina periódica de backups do banco de dados no Backblaze B2 (protocolo S3).
      </p>

      <form onSubmit={onSubmit} autoComplete="off" className="mt-5 space-y-5">
        <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-slate-800">Ativar Backup Automático</p>
            <p className="text-xs text-slate-500">
              {enabled
                ? "Rotina ativa. O sistema executará os dumps conforme o intervalo configurado."
                : "Rotina pausada. Apenas backups manuais serão executados."}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            onClick={onToggleEnabled}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
              enabled ? "bg-blue-600" : "bg-slate-300"
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                enabled ? "translate-x-6" : "translate-x-1"
              }`}
            />
          </button>
        </div>

        <SearchableSelect
          label="Frequência de Execução"
          value={intervalHours}
          options={FREQUENCY_OPTIONS}
          onChange={onIntervalChange}
        />

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Pasta de Destino no S3 / Bucket B2
          </label>
          <input
            type="text"
            name="b2_prefix_field"
            autoComplete="off"
            value={s3Prefix}
            onChange={(e) => onS3PrefixChange(e.target.value)}
            placeholder="utmfy/backups/"
            className="w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-blue-500"
          />
          <p className="mt-1 text-[11px] text-slate-400">
            Caminho relativo dentro do bucket onde os arquivos .dump.gz serão gravados.
          </p>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Limite de Retenção de Backups (Máximo de Dumps)
          </label>
          <input
            type="number"
            min={1}
            max={365}
            name="max_retention_field"
            autoComplete="off"
            value={maxRetention}
            onChange={(e) => onMaxRetentionChange(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-blue-500"
          />
          <p className="mt-1 text-[11px] text-slate-400">
            Quando a quantidade de backups ultrapassar esse limite, o backup mais antigo é excluído
            automaticamente.
          </p>
        </div>

        <button
          type="submit"
          disabled={savingSettings}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium shadow-sm disabled:opacity-60"
        >
          {savingSettings ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Salvar Configurações
        </button>
      </form>
    </div>
  );
};
