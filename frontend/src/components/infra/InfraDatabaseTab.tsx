import React from "react";
import { CheckCircle2, Clock, Database, HardDrive, Layers, Server } from "lucide-react";

import { InfraSnapshot } from "../../types/api";

interface InfraDatabaseTabProps {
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

export const InfraDatabaseTab: React.FC<InfraDatabaseTabProps> = ({ data }) => {
  const { database: db, hourly_history: history } = data;

  return (
    <div className="space-y-5">
      {/* Linha 1: 3 Cards principais */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                <Database className="w-4 h-4 text-blue-600" />
                <span>Conexões em Uso Agora</span>
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                • {db.status}
              </span>
            </div>

            <div className="mt-4 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-slate-900">{db.project_active}</span>
              <span className="text-sm text-slate-500">/ {db.pool_capacity}</span>
              <span className="text-sm font-semibold text-blue-600">
                ({db.occupancy_percent.toFixed(1)}%)
              </span>
            </div>

            <div className="mt-3 h-2 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-blue-600 transition-all"
                style={{ width: `${Math.min(100, Math.max(2, db.occupancy_percent))}%` }}
              />
            </div>
          </div>

          <p className="text-xs text-slate-500 pt-2 border-t border-slate-100">
            {db.project_idle} conexões em standby no pool ({db.project_total} abertas no projeto).
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                <Clock className="w-4 h-4 text-emerald-600" />
                <span>Maior Pico Registrado Hoje</span>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                <CheckCircle2 className="w-3 h-3" /> Pico Seguro
              </span>
            </div>

            <div className="mt-4 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-slate-900">{db.today_peak_connections}</span>
              <span className="text-sm text-slate-500">/ {db.pool_capacity}</span>
              <span className="text-sm font-semibold text-emerald-600">
                ({db.today_peak_occupancy_percent.toFixed(1)}%)
              </span>
            </div>

            <div className="mt-3 h-2 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${Math.min(100, Math.max(2, db.today_peak_occupancy_percent))}%` }}
              />
            </div>
          </div>

          <p className="text-xs text-slate-500 pt-2 border-t border-slate-100">
            Horário do pico: <strong className="text-slate-700">{formatBrasiliaFull(db.today_peak_at)}</strong>
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
            <Server className="w-4 h-4 text-indigo-600" />
            <span>Capacidade do Projeto (Pool)</span>
          </div>

          <div className="mt-2">
            <span className="text-2xl font-bold text-slate-900">{db.pool_capacity}</span>
            <span className="ml-1.5 text-sm text-slate-500">conexões simultâneas máx</span>
          </div>

          <ul className="space-y-1 text-xs text-slate-600 pt-2 border-t border-slate-100">
            <li>
              • Workers Uvicorn: <strong>{db.workers} ativo(s)</strong>
            </li>
            <li>
              • Pool Base: <strong>{db.pool_base} conexões ({db.pool_base_per_worker}/worker)</strong>
            </li>
            <li>
              • Overflow Reserva:{" "}
              <strong>+{db.overflow_total} temporárias (+{db.overflow_per_worker}/worker)</strong>
            </li>
          </ul>
        </div>
      </div>

      {/* Linha 2: 2 Cards (Conexões Globais + Tamanho no Disco) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
              <Layers className="w-4 h-4 text-violet-600" />
              <span>Conexões Globais do PostgreSQL</span>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-violet-50 text-violet-700 border border-violet-200">
              Todos os Serviços
            </span>
          </div>

          <div>
            <span className="text-2xl font-bold text-slate-900">{db.global_total}</span>
            <span className="ml-1.5 text-sm text-slate-500">conexões abertas no servidor</span>
          </div>

          <ul className="space-y-1 text-xs text-slate-600">
            <li>
              • Ativas executando queries:{" "}
              <strong className="text-blue-600">{db.global_active} conexões</strong>
            </li>
            <li>
              • Ociosas em standby: <strong>{db.global_idle} conexões</strong>
            </li>
          </ul>

          <p className="text-xs text-slate-500 pt-2 border-t border-slate-100">
            Soma de todos os serviços conectados ao PostgreSQL. Teto configurado:{" "}
            <strong className="text-slate-700">{db.max_connections} conexões</strong>.
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
              <HardDrive className="w-4 h-4 text-amber-600" />
              <span>Tamanho do Banco no Disco</span>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
              Armazenamento
            </span>
          </div>

          <div>
            <span className="text-2xl font-bold text-slate-900">{db.project_size_mb} MB</span>
            <span className="ml-1.5 text-sm text-slate-500">({db.project_db_name})</span>
          </div>

          <ul className="space-y-1 text-xs text-slate-600">
            <li>
              • Banco deste projeto: <strong>{db.project_size_mb} MB</strong>
            </li>
            <li>
              • Total do Cluster (Todos os Bancos):{" "}
              <strong className="text-amber-600">{db.cluster_size_mb} MB</strong>
            </li>
          </ul>

          <p className="text-xs text-slate-500 pt-2 border-t border-slate-100">
            Espaço em disco ocupado pelas tabelas, índices e registros do PostgreSQL.
          </p>
        </div>
      </div>

      {/* Linha 3: Histórico de Picos por Hora */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Clock className="w-4 h-4 text-blue-600" />
            <span>Histórico de Picos por Hora (Horário de Brasília)</span>
          </div>
          <span className="px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 text-slate-600">
            Últimas 24 Horas
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3 font-semibold">Período / Hora (Brasília)</th>
                <th className="px-5 py-3 font-semibold">Pico de Conexões</th>
                <th className="px-5 py-3 font-semibold">Ocupação (%)</th>
                <th className="px-5 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-5 py-8 text-center text-slate-400">
                    Nenhum pico registrado nas últimas 24 horas.
                  </td>
                </tr>
              ) : (
                history.map((row) => (
                  <tr key={row.period_label} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3 font-semibold text-slate-800">{row.period_label}</td>
                    <td className="px-5 py-3 text-slate-600">{row.peak_connections} ativas</td>
                    <td className="px-5 py-3 font-semibold text-blue-600">
                      {row.occupancy_percent.toFixed(1)}%
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-md text-xs font-medium ${
                          row.status === "Crítico"
                            ? "bg-red-50 text-red-700 border border-red-200"
                            : row.status === "Atenção"
                              ? "bg-amber-50 text-amber-700 border border-amber-200"
                              : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
