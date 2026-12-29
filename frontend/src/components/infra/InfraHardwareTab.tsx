import React from "react";
import { Cpu, HardDrive, ShieldCheck, Zap } from "lucide-react";

import { InfraSnapshot } from "../../types/api";

interface InfraHardwareTabProps {
  data: InfraSnapshot;
}

function formatBrasiliaFull(iso: string | null): string {
  if (!iso) return "Sem registro";
  try {
    const dt = new Date(iso).toLocaleString("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    return `${dt} (Horário de Brasília)`;
  } catch {
    return iso;
  }
}

function statusPill(status: string): string {
  if (status === "Crítico") return "bg-red-50 text-red-700 border border-red-200";
  if (status === "Atenção" || status === "Alto") {
    return "bg-amber-50 text-amber-700 border border-amber-200";
  }
  return "bg-emerald-50 text-emerald-700 border border-emerald-200";
}

export const InfraHardwareTab: React.FC<InfraHardwareTabProps> = ({ data }) => {
  const { ram, cpu, peaks_24h: peaks } = data;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Card Memória RAM (VPS) */}
        <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                <HardDrive className="w-4 h-4 text-blue-600" />
                <span>Memória RAM (VPS)</span>
              </div>
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${statusPill(ram.status)}`}>
                • {ram.status}
              </span>
            </div>

            <div className="mt-4 flex items-baseline gap-1.5 flex-wrap">
              <span className="text-2xl font-bold text-slate-900">{ram.used_gb.toFixed(2)} GB</span>
              <span className="text-sm text-slate-500">/ {ram.total_gb.toFixed(2)} GB</span>
              <span className="text-sm font-semibold text-blue-600">({ram.percent.toFixed(1)}%)</span>
            </div>

            <div className="mt-3 h-2 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-blue-600 transition-all"
                style={{ width: `${Math.min(100, Math.max(2, ram.percent))}%` }}
              />
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
            <span>
              Resta livre: <strong className="text-slate-700">{ram.free_gb.toFixed(2)} GB</strong>
            </span>
            <span>
              Contêiner API: <strong className="text-slate-700">{ram.container_mb.toFixed(1)} MB</strong>
            </span>
          </div>
        </div>

        {/* Card Processamento (CPU) */}
        <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                <Cpu className="w-4 h-4 text-sky-600" />
                <span>Processamento (CPU)</span>
              </div>
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${statusPill(cpu.status)}`}>
                • {cpu.status}
              </span>
            </div>

            <div className="mt-4 flex items-baseline gap-2 flex-wrap">
              <span className="text-2xl font-bold text-slate-900">{cpu.percent.toFixed(1)}%</span>
              <span className="text-sm text-slate-500">({cpu.vcpus} vCPUs disponíveis)</span>
            </div>

            <div className="mt-3 h-2 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-sky-500 transition-all"
                style={{ width: `${Math.min(100, Math.max(2, cpu.percent))}%` }}
              />
            </div>
          </div>

          <div className="text-xs text-slate-500 pt-2 border-t border-slate-100">
            Alerta dispara quando o uso sustentado passar de{" "}
            <strong className="text-slate-700">{cpu.alert_threshold_percent}%</strong>.
          </div>
        </div>

        {/* Card Maiores Picos de Hardware (24h) */}
        <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
              <Zap className="w-4 h-4 text-amber-500" />
              <span>Maiores Picos de Hardware (24h)</span>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
              Hoje
            </span>
          </div>

          <div className="space-y-3 mt-1">
            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Pico Máximo de RAM:</span>
                <span className="font-semibold text-slate-900">
                  {peaks.ram_percent.toFixed(1)}% ({peaks.ram_gb.toFixed(2)} GB)
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Registrado em: {formatBrasiliaFull(peaks.ram_at)}
              </p>
            </div>

            <div className="pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Pico Máximo de CPU:</span>
                <span className="font-semibold text-slate-900">{peaks.cpu_percent.toFixed(1)}%</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Registrado em: {formatBrasiliaFull(peaks.cpu_at)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Diretrizes de Infraestrutura */}
      <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <ShieldCheck className="w-4 h-4 text-blue-600" />
          <span>Diretrizes de Infraestrutura do Servidor</span>
        </div>
        <p className="mt-2 text-xs text-slate-600 leading-relaxed">
          Todos os horários de picos acima seguem o{" "}
          <strong>Horário Oficial de Brasília (UTC-3)</strong>. Caso o consumo de memória RAM passe
          do limite configurado, configure seu alerta via Webhook para agir antes de qualquer
          sobrecarga por falta de memória (OOM Killer).
        </p>
      </div>
    </div>
  );
};
