import React, { useCallback, useEffect, useState } from "react";
import { Activity, Bell, Cpu, Database, Loader2, RefreshCw, Server, Terminal } from "lucide-react";

import { apiRequest } from "../lib/api";
import { InfraAlertsConfig, InfraSnapshot } from "../types/api";
import { InfraAlertsTab } from "../components/infra/InfraAlertsTab";
import { InfraAuditTab } from "../components/infra/InfraAuditTab";
import { InfraBackupTab } from "../components/infra/InfraBackupTab";
import { InfraDatabaseTab } from "../components/infra/InfraDatabaseTab";
import { InfraHardwareTab } from "../components/infra/InfraHardwareTab";
import { InfraLogsTab } from "../components/infra/InfraLogsTab";
import { useToast } from "../components/ToastProvider";

type MainSectionTab = "infra" | "backup" | "logs" | "audit";
type InfraSubTab = "hardware" | "database" | "alerts";

const SERVER_MAIN_TAB_KEY = "utmfy_server_main_tab";
const SERVER_SUB_TAB_KEY = "utmfy_server_infra_subtab";

function getSavedServerMainTab(): MainSectionTab {
  const v = localStorage.getItem(SERVER_MAIN_TAB_KEY) as MainSectionTab | null;
  return v && ["infra", "backup", "logs", "audit"].includes(v) ? v : "infra";
}

function getSavedServerSubTab(): InfraSubTab {
  const v = localStorage.getItem(SERVER_SUB_TAB_KEY) as InfraSubTab | null;
  return v && ["hardware", "database", "alerts"].includes(v) ? v : "hardware";
}

export const ServidorLogsPage: React.FC = () => {
  const { showToast } = useToast();
  const [mainTab, setMainTabState] = useState<MainSectionTab>(getSavedServerMainTab);
  const [subTab, setSubTabState] = useState<InfraSubTab>(getSavedServerSubTab);

  const setMainTab = (tab: MainSectionTab) => {
    setMainTabState(tab);
    if (!window.location.search.includes("__ui_audit=1")) {
      localStorage.setItem(SERVER_MAIN_TAB_KEY, tab);
    }
  };

  const setSubTab = (tab: InfraSubTab) => {
    setSubTabState(tab);
    if (!window.location.search.includes("__ui_audit=1")) {
      localStorage.setItem(SERVER_SUB_TAB_KEY, tab);
    }
  };
  const [snapshot, setSnapshot] = useState<InfraSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadMetrics = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await apiRequest<InfraSnapshot>("/api/infra/metrics");
        setSnapshot(res);
        if (isManual) showToast("Métricas do servidor atualizadas!", "success");
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : "Erro ao carregar métricas do servidor.",
          "error"
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    loadMetrics(false);
  }, [loadMetrics]);

  const handleAlertsUpdated = (nextAlerts: InfraAlertsConfig) => {
    setSnapshot((prev) => (prev ? { ...prev, alerts: nextAlerts } : prev));
  };

  return (
    <div className="space-y-5">
      {/* Abas superiores: Infraestrutura & Recursos | Backup Automático (S3) | Logs do Sistema */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setMainTab("infra")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-colors ${
            mainTab === "infra"
              ? "bg-blue-50 text-blue-700 border-blue-200 shadow-sm"
              : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
          }`}
        >
          <Server className="w-4 h-4" />
          <span>Infraestrutura &amp; Recursos</span>
        </button>

        <button
          type="button"
          onClick={() => setMainTab("backup")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-colors ${
            mainTab === "backup"
              ? "bg-blue-50 text-blue-700 border-blue-200 shadow-sm"
              : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
          }`}
        >
          <Database className="w-4 h-4" />
          <span>Backup Automático (S3)</span>
        </button>

        <button
          type="button"
          onClick={() => setMainTab("logs")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-colors ${
            mainTab === "logs"
              ? "bg-blue-50 text-blue-700 border-blue-200 shadow-sm"
              : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
          }`}
        >
          <Terminal className="w-4 h-4" />
          <span>Logs do Sistema</span>
        </button>

        <button
          type="button"
          data-testid="tab-server-audit"
          data-audit-ignore="true"
          onClick={() => setMainTab("audit")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-colors ${
            mainTab === "audit"
              ? "bg-blue-50 text-blue-700 border-blue-200 shadow-sm"
              : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
          }`}
        >
          <Activity className="w-4 h-4" />
          <span>Auditoria da Plataforma</span>
        </button>
      </div>

      {mainTab === "logs" ? (
        <InfraLogsTab />
      ) : mainTab === "backup" ? (
        <InfraBackupTab />
      ) : mainTab === "audit" ? (
        <InfraAuditTab />
      ) : (
        <>
          {/* Cabeçalho principal + botão Atualizar */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                <Server className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Infraestrutura &amp; Recursos do Servidor
                </h2>
                <p className="text-xs text-slate-500">
                  Painel organizado por abas com métricas de RAM, CPU, Conexões do PostgreSQL e
                  Webhooks de notificação (Horário Oficial de Brasília).
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => loadMetrics(true)}
              disabled={refreshing || loading}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium shadow-sm disabled:opacity-60"
            >
              {refreshing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              Atualizar
            </button>
          </div>

          {/* 3 sub-abas com badges em tempo real */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSubTab("hardware")}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border transition-colors ${
                subTab === "hardware"
                  ? "bg-blue-50 text-blue-700 border-blue-300 shadow-sm"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
            >
              <Cpu className="w-4 h-4" />
              <span>Recursos do Servidor (RAM &amp; CPU)</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                  subTab === "hardware" ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                {snapshot ? `${snapshot.ram.percent.toFixed(1)}% RAM` : "--"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSubTab("database")}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border transition-colors ${
                subTab === "database"
                  ? "bg-blue-50 text-blue-700 border-blue-300 shadow-sm"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
            >
              <Database className="w-4 h-4" />
              <span>Conexões &amp; Banco (PostgreSQL)</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                  subTab === "database" ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                {snapshot ? `${snapshot.database.occupancy_percent.toFixed(1)}% Pool` : "--"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSubTab("alerts")}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border transition-colors ${
                subTab === "alerts"
                  ? "bg-blue-50 text-blue-700 border-blue-300 shadow-sm"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
            >
              <Bell className="w-4 h-4" />
              <span>Configurações de Alertas (Webhook)</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                  snapshot?.alerts.is_active
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-100 text-slate-500"
                }`}
              >
                {snapshot?.alerts.is_active ? "Ativo" : "Inativo"}
              </span>
            </button>
          </div>

          {loading || !snapshot ? (
            <div className="flex items-center justify-center py-20 text-slate-400 gap-2">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span className="text-sm">Coletando métricas do servidor...</span>
            </div>
          ) : (
            <>
              {subTab === "hardware" && <InfraHardwareTab data={snapshot} />}
              {subTab === "database" && <InfraDatabaseTab data={snapshot} />}
              {subTab === "alerts" && (
                <InfraAlertsTab
                  initialConfig={snapshot.alerts}
                  onUpdated={handleAlertsUpdated}
                />
              )}
            </>
          )}
        </>
      )}
    </div>
  );
};
