import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  Calendar,
  Clock,
  Copy,
  Filter,
  Globe,
  Info,
  Loader2,
  RefreshCw,
  Search,
  Terminal,
} from "lucide-react";

import { apiRequest } from "../../lib/api";
import { ContainerLogsResponse } from "../../types/api";
import { SearchableSelect } from "../SearchableSelect";
import { useToast } from "../ToastProvider";

const SERVICES = [
  { key: "backend", label: "Backend (FastAPI)" },
  { key: "frontend", label: "Frontend (Nginx)" },
];

const TAIL_OPTIONS = [
  { value: "50", label: "50 linhas" },
  { value: "100", label: "100 linhas" },
  { value: "250", label: "250 linhas" },
  { value: "500", label: "500 linhas" },
];

type LogTypeFilter = "all" | "info" | "warn" | "error" | "http";

function todayBrasiliaISO(): string {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
}

const LEVEL_BADGE: Record<string, { label: string; cls: string }> = {
  info: { label: "INFO", cls: "bg-blue-500/20 text-blue-300 border border-blue-500/30" },
  warn: { label: "WARN", cls: "bg-amber-500/20 text-amber-300 border border-amber-500/30" },
  error: { label: "ERROR", cls: "bg-red-500/20 text-red-300 border border-red-500/30" },
  http: { label: "HTTP", cls: "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30" },
};

export const InfraLogsTab: React.FC = () => {
  const { showToast } = useToast();
  const [service, setService] = useState("backend");
  const [dateStr, setDateStr] = useState("");
  const [timeFrom, setTimeFrom] = useState("");
  const [timeTo, setTimeTo] = useState("");
  const [search, setSearch] = useState("");
  const [tail, setTail] = useState("100");
  const [logType, setLogType] = useState<LogTypeFilter>("all");
  const [autoRefresh, setAutoRefresh] = useState(false);

  const [data, setData] = useState<ContainerLogsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const terminalRef = useRef<HTMLDivElement | null>(null);

  const loadLogs = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      const params = new URLSearchParams({
        service,
        tail,
        log_type: logType,
      });
      if (search.trim()) params.set("search", search.trim());
      if (dateStr) params.set("date", dateStr);
      if (timeFrom) params.set("time_from", timeFrom);
      if (timeTo) params.set("time_to", timeTo);

      try {
        const res = await apiRequest<ContainerLogsResponse>(`/api/infra/logs?${params.toString()}`);
        setData(res);
      } catch (err) {
        if (!silent) {
          showToast(err instanceof Error ? err.message : "Erro ao carregar logs.", "error");
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [service, tail, logType, search, dateStr, timeFrom, timeTo, showToast]
  );

  useEffect(() => {
    loadLogs(false);
  }, [loadLogs]);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = window.setInterval(() => {
      loadLogs(true);
    }, 5000);
    return () => window.clearInterval(id);
  }, [autoRefresh, loadLogs]);

  const handleCopy = async () => {
    if (!data || data.lines.length === 0) {
      showToast("Nenhuma linha de log para copiar.", "error");
      return;
    }
    const text = data.lines
      .map((l) => `${l.timestamp ? `[${l.timestamp}] ` : ""}${l.message}`)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${data.lines.length} linha(s) de log copiadas!`, "success");
    } catch {
      showToast("Não foi possível copiar os logs.", "error");
    }
  };

  const scrollToBottom = () => {
    if (terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  };

  const counts = data?.counts ?? { all: 0, info: 0, warn: 0, error: 0, http: 0 };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Gerenciamento de logs</h2>
        <p className="text-xs text-slate-500">
          Acompanhe e diagnostique logs por contêiner, data e horário de Brasília.
        </p>
      </div>

      {/* Seletor de Contêineres */}
      <div className="flex flex-wrap items-center gap-2">
        {SERVICES.map((svc) => {
          const active = service === svc.key;
          return (
            <button
              key={svc.key}
              type="button"
              onClick={() => setService(svc.key)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-colors ${
                active
                  ? "bg-blue-50 text-blue-700 border-blue-300 shadow-sm"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
            >
              <Terminal className="w-4 h-4" />
              <span>{svc.label}</span>
            </button>
          );
        })}
      </div>

      {/* Barra de Filtro por Período (Horário de Brasília) */}
      <div className="bg-white rounded-xl border border-slate-200/80 p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-600">
          <div className="flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-blue-600" />
            <span className="font-medium">Data:</span>
            <input
              type="date"
              value={dateStr}
              onChange={(e) => setDateStr(e.target.value)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-blue-500"
            />
            <button
              type="button"
              onClick={() => setDateStr(todayBrasiliaISO())}
              className="px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 font-medium"
            >
              Hoje
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-slate-400" />
            <span>De:</span>
            <input
              type="time"
              value={timeFrom}
              onChange={(e) => setTimeFrom(e.target.value)}
              className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs text-slate-700 outline-none focus:border-blue-500"
            />
            <span>Até:</span>
            <input
              type="time"
              value={timeTo}
              onChange={(e) => setTimeTo(e.target.value)}
              className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs text-slate-700 outline-none focus:border-blue-500"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => loadLogs(false)}
          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium shadow-sm"
        >
          <Search className="w-3.5 h-3.5" />
          Filtrar período
        </button>
      </div>

      {/* Barra de Busca + Ações */}
      <div className="bg-white rounded-xl border border-slate-200/80 p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[220px]">
          <Filter className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            autoComplete="off"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar por texto nos logs..."
            className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-xs text-slate-700 outline-none focus:border-blue-500"
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500">Linhas:</span>
          <SearchableSelect value={tail} options={TAIL_OPTIONS} onChange={setTail} className="w-32" />
        </div>

        <button
          type="button"
          onClick={() => setAutoRefresh((prev) => !prev)}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${
            autoRefresh
              ? "bg-emerald-50 border-emerald-300 text-emerald-700"
              : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          {autoRefresh ? "Auto (5s)" : "Auto (Desligado)"}
        </button>

        <button
          type="button"
          onClick={() => loadLogs(false)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 disabled:opacity-50"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          Atualizar
        </button>

        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
        >
          <Copy className="w-3.5 h-3.5" />
          Copiar
        </button>

        <button
          type="button"
          onClick={scrollToBottom}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
        >
          <ArrowDown className="w-3.5 h-3.5" />
          Fim
        </button>
      </div>

      {/* Separar por tipo */}
      <div className="bg-white rounded-xl border border-slate-200/80 px-4 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-500 font-medium mr-1">Separar por tipo:</span>
        {(
          [
            { key: "all", label: "Todos", count: counts.all, icon: Filter },
            { key: "info", label: "Info", count: counts.info, icon: Info },
            { key: "warn", label: "Avisos", count: counts.warn, icon: AlertTriangle },
            { key: "error", label: "Erros", count: counts.error, icon: AlertCircle },
            { key: "http", label: "HTTP", count: counts.http, icon: Globe },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = logType === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setLogType(item.key)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-medium transition-colors ${
                active
                  ? "bg-blue-50 border-blue-300 text-blue-700"
                  : "bg-white border-transparent text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-600">
                {item.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Console Terminal */}
      <div className="rounded-xl overflow-hidden border border-slate-800 bg-[#0d1526] shadow-lg">
        <div className="px-4 py-2.5 bg-[#121d33] border-b border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500/90" />
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400/90" />
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/90" />
            </div>
            <code className="font-mono text-slate-300">
              {data?.command || `docker logs --tail ${tail} utmfy_${service}`}
            </code>
          </div>
          <span>{data?.total_lines ?? 0} linha(s)</span>
        </div>

        <div
          ref={terminalRef}
          className="p-4 max-h-[460px] overflow-y-auto font-mono text-xs space-y-1.5"
        >
          {loading && !data ? (
            <div className="py-12 text-center text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin inline mr-2" />
              Carregando logs do contêiner...
            </div>
          ) : data?.error ? (
            <div className="py-8 text-center text-amber-300">{data.error}</div>
          ) : !data || data.lines.length === 0 ? (
            <div className="py-12 text-center text-slate-500">
              Nenhuma linha de log encontrada para os filtros selecionados.
            </div>
          ) : (
            data.lines.map((line) => {
              const badge = LEVEL_BADGE[line.level] || LEVEL_BADGE.info;
              return (
                <div
                  key={`${line.line_number}-${line.timestamp ?? ""}`}
                  className="flex items-start gap-2.5 leading-relaxed hover:bg-white/5 px-1.5 py-0.5 rounded"
                >
                  <span className="w-8 text-right text-slate-500 select-none shrink-0">
                    {line.line_number}
                  </span>
                  <span
                    className={`px-1.5 py-0.2 rounded text-[10px] font-semibold shrink-0 mt-0.5 ${badge.cls}`}
                  >
                    {badge.label}
                  </span>
                  <span className="text-slate-200 break-all">
                    {line.timestamp && (
                      <span className="text-slate-400 mr-1.5">[{line.timestamp}]</span>
                    )}
                    {line.message}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
