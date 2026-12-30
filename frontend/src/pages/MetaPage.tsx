import React, { useCallback, useEffect, useState } from "react";
import {
  ChevronRight,
  FolderKanban,
  Layers,
  LayoutGrid,
  Smartphone,
  X,
} from "lucide-react";

import { apiRequest } from "../lib/api";
import {
  DashboardFiltersData,
  MetaLevel,
  MetaLevelResponse,
  MetaRow,
  PageKey,
} from "../types/api";
import { MetaBudgetModal } from "../components/MetaBudgetModal";
import { DEFAULT_META_COLUMNS, MetaColumnKey } from "../components/MetaColumnsMenu";
import { MetaDataTable, MetaSortKey } from "../components/MetaDataTable";
import { MetaFiltersBar } from "../components/MetaFiltersBar";
import { MetaSyncProgressModal } from "../components/MetaSyncProgressModal";
import { useToast } from "../components/ToastProvider";
import { DEFAULT_AUTO_REFRESH_MS, useAutoRefresh } from "../hooks/useAutoRefresh";

interface MetaPageProps {
  onNavigate: (page: PageKey) => void;
}

const TABS: {
  key: MetaLevel;
  label: string;
  plural: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { key: "accounts", label: "Contas", plural: "CONTAS", icon: Layers },
  { key: "campaigns", label: "Campanhas", plural: "CAMPANHAS", icon: FolderKanban },
  { key: "adsets", label: "Conjuntos", plural: "CONJUNTOS", icon: LayoutGrid },
  { key: "ads", label: "Anúncios", plural: "ANÚNCIOS", icon: Smartphone },
];

const CATEGORY_CYCLE: ("sales" | "leads" | "content")[] = ["sales", "content", "leads"];
const CATEGORY_LABEL: Record<string, string> = {
  sales: "Vendas",
  leads: "Leads",
  content: "Conteúdo",
};

const META_LEVEL_KEY = "utmfy_meta_level";
const META_COLUMNS_KEY = "lucroads_meta_columns_v1";

function getSavedMetaColumns(): Record<MetaColumnKey, boolean> {
  try {
    const raw = localStorage.getItem(META_COLUMNS_KEY);
    if (!raw) return { ...DEFAULT_META_COLUMNS };
    return { ...DEFAULT_META_COLUMNS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_META_COLUMNS };
  }
}

function getSavedMetaLevel(): MetaLevel {
  const v = localStorage.getItem(META_LEVEL_KEY) as MetaLevel | null;
  return v && ["accounts", "campaigns", "adsets", "ads"].includes(v) ? v : "campaigns";
}

export const MetaPage: React.FC<MetaPageProps> = ({ onNavigate }) => {
  const { showToast } = useToast();
  const [level, setLevelState] = useState<MetaLevel>(getSavedMetaLevel);

  const setLevel = (next: MetaLevel) => {
    setLevelState(next);
    if (!window.location.search.includes("__ui_audit=1")) {
      localStorage.setItem(META_LEVEL_KEY, next);
    }
  };

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [includeHidden, setIncludeHidden] = useState(false);
  const [preset, setPreset] = useState("last_30d");
  const [adAccountId, setAdAccountId] = useState("");
  const [productId, setProductId] = useState("");
  const [sortBy, setSortBy] = useState<MetaSortKey>("spend");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [syncDays, setSyncDays] = useState("7");
  const [drillCampaign, setDrillCampaign] = useState<{ id: number; name: string } | null>(null);
  const [drillAdSet, setDrillAdSet] = useState<{ id: number; name: string } | null>(null);
  const [page, setPage] = useState(1);

  const [filtersData, setFiltersData] = useState<DashboardFiltersData | null>(null);
  const [tableData, setTableData] = useState<MetaLevelResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [budgetTarget, setBudgetTarget] = useState<MetaRow | null>(null);
  const [savingBudget, setSavingBudget] = useState(false);
  const [visibleColumns, setVisibleColumns] =
    useState<Record<MetaColumnKey, boolean>>(getSavedMetaColumns);

  const handleToggleColumn = (key: MetaColumnKey) => {
    setVisibleColumns((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      localStorage.setItem(META_COLUMNS_KEY, JSON.stringify(next));
      return next;
    });
  };

  const handleResetColumns = () => {
    const next = { ...DEFAULT_META_COLUMNS };
    setVisibleColumns(next);
    localStorage.setItem(META_COLUMNS_KEY, JSON.stringify(next));
  };

  const loadFilters = useCallback(() => {
    apiRequest<DashboardFiltersData>("/api/dashboard/filters")
      .then(setFiltersData)
      .catch(() => {});
  }, []);

  const loadTable = useCallback(
    (silent = false) => {
      if (!silent) setLoading(true);
      const params = new URLSearchParams({
        preset,
        page: String(page),
        limit: "20",
        sort_by: sortBy,
        sort_dir: sortDir,
        include_hidden: String(includeHidden),
      });
      if (search.trim()) params.set("search", search.trim());
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (categoryFilter !== "ALL") params.set("category", categoryFilter);
      if (adAccountId) params.set("ad_account_id", adAccountId);
      if (productId) params.set("product_id", productId);
      if ((level === "adsets" || level === "ads") && drillCampaign) {
        params.set("campaign_id", String(drillCampaign.id));
      }
      if (level === "ads" && drillAdSet) {
        params.set("ad_set_id", String(drillAdSet.id));
      }

      return apiRequest<MetaLevelResponse>(`/api/meta/${level}?${params.toString()}`)
        .then(setTableData)
        .catch((err) => {
          if (!silent) showToast(err instanceof Error ? err.message : "Erro ao carregar dados da Meta.", "error");
        })
        .finally(() => {
          if (!silent) setLoading(false);
        });
    },
    [level, preset, page, sortBy, sortDir, includeHidden, search, statusFilter, categoryFilter, adAccountId, productId, drillCampaign, drillAdSet, showToast]
  );

  useEffect(() => { loadFilters(); }, [loadFilters]);
  useEffect(() => { loadTable(); }, [loadTable]);

  useAutoRefresh(
    () => {
      loadFilters();
      return loadTable(true);
    },
    DEFAULT_AUTO_REFRESH_MS,
    !syncing && !budgetTarget
  );

  const handleTabChange = (next: MetaLevel) => {
    setLevel(next);
    setPage(1);
    if (next === "accounts" || next === "campaigns") {
      setDrillCampaign(null);
      setDrillAdSet(null);
    } else if (next === "adsets") {
      setDrillAdSet(null);
    }
  };

  const handleSort = (col: MetaSortKey) => {
    setPage(1);
    if (sortBy === col) {
      setSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortBy(col);
      setSortDir(col === "name" ? "asc" : "desc");
    }
  };

  const handleDrillDown = (row: { id: number; name: string }) => {
    if (level === "accounts") {
      setAdAccountId(String(row.id));
      setDrillCampaign(null);
      setDrillAdSet(null);
      setLevel("campaigns");
      setPage(1);
    } else if (level === "campaigns") {
      setDrillCampaign({ id: row.id, name: row.name });
      setDrillAdSet(null);
      setLevel("adsets");
      setPage(1);
    } else if (level === "adsets") {
      setDrillAdSet({ id: row.id, name: row.name });
      setLevel("ads");
      setPage(1);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await apiRequest<{
        summary: { synced_accounts: number; synced_campaigns: number; errors: string[] };
      }>("/api/integrations/meta/sync", {
        method: "POST",
        body: JSON.stringify({ days_back: Number(syncDays) }),
      });
      if (res.summary.errors.length > 0 && res.summary.synced_accounts === 0) {
        showToast(res.summary.errors[0], "error");
      } else {
        showToast(
          `Sincronizado (${syncDays}d): ${res.summary.synced_accounts} conta(s), ${res.summary.synced_campaigns} campanha(s).`,
          "success"
        );
      }
      loadFilters();
      loadTable();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao sincronizar com a Meta.", "error");
    } finally {
      setSyncing(false);
    }
  };

  const handleToggleStatus = async (row: MetaRow) => {
    if (level === "accounts") return;
    const nextStatus = row.status === "ACTIVE" ? "PAUSED" : "ACTIVE";
    setTogglingId(row.id);
    try {
      await apiRequest(`/api/meta/${level}/${row.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      showToast(
        `${row.name}: ${nextStatus === "ACTIVE" ? "ativada" : "pausada"} na Meta Ads.`,
        "success"
      );
      loadTable();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao alterar status na Meta.", "error");
    } finally {
      setTogglingId(null);
    }
  };

  const handleSaveBudget = async (newBudgetCents: number) => {
    if (!budgetTarget || level === "accounts" || level === "ads") return;
    setSavingBudget(true);
    try {
      await apiRequest(`/api/meta/${level}/${budgetTarget.id}`, {
        method: "PATCH",
        body: JSON.stringify({ daily_budget_cents: newBudgetCents }),
      });
      showToast(`Orçamento de "${budgetTarget.name}" atualizado na Meta Ads.`, "success");
      setBudgetTarget(null);
      loadTable();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao atualizar orçamento na Meta.", "error");
    } finally {
      setSavingBudget(false);
    }
  };

  const handleCycleCategory = async (row: MetaRow) => {
    const current = (row.category || "sales") as "sales" | "leads" | "content";
    const next = CATEGORY_CYCLE[(CATEGORY_CYCLE.indexOf(current) + 1) % CATEGORY_CYCLE.length];
    try {
      await apiRequest(`/api/meta/campaigns/${row.id}/local`, {
        method: "PATCH",
        body: JSON.stringify({ category: next }),
      });
      showToast(`"${row.name}" classificada como ${CATEGORY_LABEL[next]}.`, "success");
      loadTable();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao classificar campanha.", "error");
    }
  };

  const handleToggleHidden = async (row: MetaRow) => {
    const nextHidden = !row.is_hidden;
    try {
      await apiRequest(`/api/meta/campaigns/${row.id}/local`, {
        method: "PATCH",
        body: JSON.stringify({ is_hidden: nextHidden }),
      });
      showToast(
        nextHidden
          ? `"${row.name}" ocultada do painel (continua ativa na Meta).`
          : `"${row.name}" reexibida no painel.`,
        "success"
      );
      loadTable();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao alterar visibilidade.", "error");
    }
  };

  const currentTab = TABS.find((t) => t.key === level) || TABS[1];
  const accountOptions = [
    { value: "", label: "Qualquer" },
    ...(filtersData?.ad_accounts.map((a) => ({ value: String(a.id), label: a.name })) || []),
  ];
  const productOptions = [
    { value: "", label: "Qualquer" },
    ...(filtersData?.products.map((p) => ({ value: String(p.id), label: p.name })) || []),
  ];
  const hasDrill =
    ((level === "adsets" || level === "ads") && drillCampaign) || (level === "ads" && drillAdSet);

  return (
    <div className="space-y-4">
      {filtersData && !filtersData.meta_connected && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-5 py-3.5 text-sm text-red-700">
          <div className="font-semibold uppercase text-xs tracking-wide mb-0.5">
            Configuração Incompleta!
          </div>
          <div>
            Você ainda não conectou sua conta da Meta Ads.{" "}
            <button
              type="button"
              onClick={() => onNavigate("configuracoes")}
              className="underline font-medium hover:text-red-900"
            >
              Por favor, clique aqui para configurar.
            </button>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="grid grid-cols-4 border-b border-slate-200">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = level === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => handleTabChange(tab.key)}
                className={`flex items-center justify-center gap-2 py-3.5 text-sm font-medium border-b-2 transition-colors ${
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

        <MetaFiltersBar
          showCategoryControls={level !== "accounts"}
          lastSyncAt={filtersData?.meta_last_sync_at ?? null}
          syncDays={syncDays}
          syncing={syncing}
          search={search}
          statusFilter={statusFilter}
          categoryFilter={categoryFilter}
          includeHidden={includeHidden}
          preset={preset}
          adAccountId={adAccountId}
          productId={productId}
          accountOptions={accountOptions}
          productOptions={productOptions}
          onSyncDaysChange={setSyncDays}
          onSync={handleSync}
          onSearchChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          onStatusChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
          onCategoryChange={(v) => {
            setCategoryFilter(v);
            setPage(1);
          }}
          onToggleIncludeHidden={() => {
            setIncludeHidden((prev) => !prev);
            setPage(1);
          }}
          onPresetChange={(v) => {
            setPreset(v);
            setPage(1);
          }}
          onAdAccountChange={(v) => {
            setAdAccountId(v);
            setPage(1);
          }}
          onProductChange={(v) => {
            setProductId(v);
            setPage(1);
          }}
          visibleColumns={visibleColumns}
          onToggleColumn={handleToggleColumn}
          onResetColumns={handleResetColumns}
        />

        {hasDrill && (
          <div className="px-5 py-2.5 bg-blue-50/60 border-b border-blue-100 flex flex-wrap items-center gap-2 text-xs text-blue-800">
            <span className="font-medium text-blue-600">Filtro ativo:</span>
            {drillCampaign && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-blue-200 font-medium">
                Campanha: {drillCampaign.name}
                <button
                  type="button"
                  onClick={() => {
                    setDrillCampaign(null);
                    setDrillAdSet(null);
                    setPage(1);
                  }}
                  className="text-blue-400 hover:text-blue-700"
                  aria-label="Limpar filtro de campanha"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {level === "ads" && drillAdSet && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-blue-400" />
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-blue-200 font-medium">
                  Conjunto: {drillAdSet.name}
                  <button
                    type="button"
                    onClick={() => {
                      setDrillAdSet(null);
                      setPage(1);
                    }}
                    className="text-blue-400 hover:text-blue-700"
                    aria-label="Limpar filtro de conjunto"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              </>
            )}
          </div>
        )}

        <MetaDataTable
          level={level}
          tabLabel={currentTab.label}
          tabPlural={currentTab.plural}
          tableData={tableData}
          loading={loading}
          page={page}
          sortBy={sortBy}
          sortDir={sortDir}
          togglingId={togglingId}
          visibleColumns={visibleColumns}
          onSort={handleSort}
          onDrillDown={handleDrillDown}
          onToggleStatus={handleToggleStatus}
          onEditBudget={setBudgetTarget}
          onCycleCategory={handleCycleCategory}
          onToggleHidden={handleToggleHidden}
          onPageChange={setPage}
        />
      </div>

      <MetaSyncProgressModal isOpen={syncing} />

      <MetaBudgetModal
        isOpen={Boolean(budgetTarget)}
        entityName={budgetTarget?.name ?? ""}
        levelLabel={level === "campaigns" ? "Campanha" : "Conjunto"}
        currentBudgetCents={budgetTarget?.budget_cents ?? 0}
        saving={savingBudget}
        onClose={() => setBudgetTarget(null)}
        onConfirm={handleSaveBudget}
      />
    </div>
  );
};
