import React, { useState } from "react";
import { ClipboardList, Link2, Percent } from "lucide-react";

import { IntegrationsPage } from "./IntegrationsPage";
import { TaxasPage } from "./TaxasPage";
import { UtmsPage } from "./UtmsPage";

type ConfigTab = "integracoes" | "utms" | "taxas";

const CONFIG_TABS: {
  key: ConfigTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { key: "integracoes", label: "Integrações", icon: Link2 },
  { key: "utms", label: "UTMs", icon: ClipboardList },
  { key: "taxas", label: "Taxas e Impostos", icon: Percent },
];

const CONFIG_TAB_KEY = "utmfy_config_tab";

function getSavedConfigTab(): ConfigTab {
  const v = localStorage.getItem(CONFIG_TAB_KEY) as ConfigTab | null;
  return v && ["integracoes", "utms", "taxas"].includes(v) ? v : "integracoes";
}

export const ConfiguracoesPage: React.FC = () => {
  const [activeTab, setActiveTabState] = useState<ConfigTab>(getSavedConfigTab);

  const setActiveTab = (tab: ConfigTab) => {
    setActiveTabState(tab);
    if (!window.location.search.includes("__ui_audit=1")) {
      localStorage.setItem(CONFIG_TAB_KEY, tab);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="flex border-b border-slate-200">
          {CONFIG_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-5 py-3.5 text-sm font-medium border-b-2 transition-colors ${
                  active
                    ? "border-blue-600 text-blue-600 bg-blue-50/30"
                    : "border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {activeTab === "integracoes" && <IntegrationsPage />}
      {activeTab === "utms" && <UtmsPage />}
      {activeTab === "taxas" && <TaxasPage />}
    </div>
  );
};
