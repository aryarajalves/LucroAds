import React, { useState } from "react";
import { Bot, ClipboardList, Link2, Percent, Sparkles, Zap } from "lucide-react";

import { AiSettingsTab } from "../components/AiSettingsTab";
import { AutomationRulesTab } from "../components/AutomationRulesTab";
import { McpConfigTab } from "../components/McpConfigTab";
import { IntegrationsPage } from "./IntegrationsPage";
import { TaxasPage } from "./TaxasPage";
import { UtmsPage } from "./UtmsPage";

type ConfigTab = "integracoes" | "utms" | "taxas" | "regras" | "ia" | "mcp";

interface ConfiguracoesPageProps {
  userRole?: string;
}

const CONFIG_TABS: {
  key: ConfigTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}[] = [
  { key: "integracoes", label: "Integrações", icon: Link2 },
  { key: "utms", label: "UTMs", icon: ClipboardList },
  { key: "taxas", label: "Taxas e Impostos", icon: Percent },
  { key: "regras", label: "Regras Automáticas", icon: Zap, adminOnly: true },
  { key: "ia", label: "IA & Modelos", icon: Sparkles, adminOnly: true },
  { key: "mcp", label: "MCP", icon: Bot, adminOnly: true },
];

const CONFIG_TAB_KEY = "utmfy_config_tab";

function getSavedConfigTab(canSeeAdminTabs: boolean): ConfigTab {
  const v = localStorage.getItem(CONFIG_TAB_KEY) as ConfigTab | null;
  if ((v === "mcp" || v === "regras" || v === "ia") && !canSeeAdminTabs) return "integracoes";
  return v && ["integracoes", "utms", "taxas", "regras", "ia", "mcp"].includes(v)
    ? v
    : "integracoes";
}

export const ConfiguracoesPage: React.FC<ConfiguracoesPageProps> = ({
  userRole = "super_admin",
}) => {
  const canSeeAdminTabs = userRole === "super_admin" || userRole === "admin";
  const [activeTab, setActiveTabState] = useState<ConfigTab>(() =>
    getSavedConfigTab(canSeeAdminTabs)
  );

  const visibleTabs = CONFIG_TABS.filter((t) => !t.adminOnly || canSeeAdminTabs);

  const setActiveTab = (tab: ConfigTab) => {
    setActiveTabState(tab);
    if (!window.location.search.includes("__ui_audit=1")) {
      localStorage.setItem(CONFIG_TAB_KEY, tab);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="flex overflow-x-auto border-b border-slate-200">
          {visibleTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-4 sm:px-5 py-3.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "border-blue-600 text-blue-600 bg-blue-50/30"
                    : "border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {activeTab === "integracoes" && <IntegrationsPage />}
      {activeTab === "utms" && <UtmsPage />}
      {activeTab === "taxas" && <TaxasPage />}
      {activeTab === "regras" && canSeeAdminTabs && <AutomationRulesTab />}
      {activeTab === "ia" && canSeeAdminTabs && <AiSettingsTab />}
      {activeTab === "mcp" && canSeeAdminTabs && <McpConfigTab />}
    </div>
  );
};
