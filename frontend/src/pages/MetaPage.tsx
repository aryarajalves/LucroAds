import React, { useCallback, useEffect, useState } from "react";
import { FolderKanban, Layers, LayoutGrid, Smartphone, Sprout } from "lucide-react";

import { apiRequest } from "../lib/api";
import {
  DashboardFiltersData,
  MetaLevel,
  MetaLevelResponse,
  MetaRow,
  PageKey,
} from "../types/api";
import { getDefaultCustomRange } from "../components/CustomDateRangeInputs";
import { MetaAdPreviewModal } from "../components/MetaAdPreviewModal";
import { MetaBudgetModal } from "../components/MetaBudgetModal";
import { MetaDataTable, MetaSortKey } from "../components/MetaDataTable";
import { MetaDrillBreadcrumb } from "../components/MetaDrillBreadcrumb";
import { MetaFiltersBar } from "../components/MetaFiltersBar";
import { MetaSyncProgressModal } from "../components/MetaSyncProgressModal";
import { MetaViewsMenu } from "../components/MetaViewsMenu";
import { OrganicSalesPanel } from "../components/OrganicSalesPanel";
import { useToast } from "../components/ToastProvider";
import { DEFAULT_AUTO_REFRESH_MS, useAutoRefresh } from "../hooks/useAutoRefresh";
import { useMetaColumns } from "../hooks/useMetaColumns";
import {
  getSavedMetaLevel,
  META_LEVEL_KEY,
  MetaTabKey,
  useMetaViews,
} from "../hooks/useMetaViews";

interface MetaPageProps {
  onNavigate: (page: PageKey) => void;
}

const TABS: {
  key: MetaTabKey;
  label: string;
  plural: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { key: "accounts", label: "Contas", plural: "CONTAS", icon: Layers },
  { key: "campaigns", label: "Campanhas", plural: "CAMPANHAS", icon: FolderKanban },
  { key: "adsets", label: "Conjuntos", plural: "CONJUNTOS", icon: LayoutGrid },
  { key: "ads", label: "Anúncios", plural: "ANÚNCIOS", icon: Smartphone },
  { key: "organic", label: "Orgânico", plural: "ORGÂNICO", icon: Sprout },
];

const CATEGORY_CYCLE: ("sales" | "leads" | "content")[] = ["sales", "content", "leads"];
const CATEGORY_LABEL: Record<string, string> = { sales: "Vendas", leads: "Leads", content: "Conteúdo" };

export const MetaPage: React.FC<MetaPageProps> = ({ onNavigate }) => {
  const { showToast } = useToast();
  const [level, setLevelState] = useState<MetaTabKey>(getSavedMetaLevel);

  const setLevel = (next: MetaTabKey) => {
    setLevelState(next);
    if (!window.location.search.includes("__ui_audit=1")) {
      localStorage.setItem(META_LEVEL_KEY, next);
    }
  };

  const [search, setSearch] = useState("");
  const {
    filters: savedFilters,
    setStatusFilter,
    setCategoryFilter,
    toggleIncludeHidden,
    toggleOnlyWithSales,
    allViews,
    activeViewId,
    applyView,
    saveCurrentView,
    deleteCustomView,
  } = useMetaViews();
  const { statusFilter, categoryFilter, includeHidden, onlyWithSales } = savedFilters;
  const [preset, setPreset] = useState("today");
  const defaultRange = getDefaultCustomRange();
  const [startDate, setStartDate] = useState(defaultRange.startDate);
  const [endDate, setEndDate] = useState(defaultRange.endDate);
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
  const [previewAd, setPreviewAd] = useState<MetaRow | null>(null);
  const {
    visibleColumns,
    columnOrder,
    toggleColumn: handleToggleColumn,
    reorderColumns: handleReorderColumns,
    applyColumns: handleApplyColumns,
    resetColumns: handleResetColumns,
  } = useMetaColumns();

  const loadFilters = useCallback(() => {
    apiRequest<DashboardFiltersData>("/api/dashboard/filters")
      .then(setFiltersData)
      .catch(() => {});
  }, []);

  const loadTable = useCallback(
    (silent = false) => {
      if (level === "organic") {
        setLoading(false);
        return Promise.resolve();
      }
      if (preset === "custom" && (!startDate || !endDate)) {
        return Promise.resolve();
      }
      if (!silent) setLoading(true);
      const params = new URLSearchParams({
        preset,
        page: String(page),
        limit: "20",
        sort_by: sortBy,
        sort_dir: sortDir,
        include_hidden: String(includeHidden),
        only_with_sales: String(onlyWithSales),
      });
      if (preset === "custom" && startDate && endDate) {
        params.set("start_date", startDate);
        params.set("end_date", endDate);
      }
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
    [level, preset, startDate, endDate, page, sortBy, sortDir, includeHidden, onlyWithSales, search, statusFilter, categoryFilter, adAccountId, productId, drillCampaign, drillAdSet, showToast]
  );

  useEffect(() => { loadFilters(); }, [loadFilters]);
  useEffect(() => { loadTable(); }, [loadTable]);

  useAutoRefresh(
    () => {
      loadFilters();
      return loadTable(true);
    },
    DEFAULT_AUTO_REFRESH_MS,
    !syncing && !budgetTarget && !previewAd
  );

  const handleTabChange = (next: MetaTabKey) => {
    setLevel(next);
    setPage(1);
    if (next === "accounts" || next === "campaigns" || next === "organic") {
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

  const withPageReset = <T,>(fn: (v: T) => void) => (v: T) => {
    fn(v);
    setPage(1);
  };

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
        <div className="flex overflow-x-auto md:grid md:grid-cols-5 border-b border-slate-200">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = level === tab.key;
            const activeCls =
              tab.key === "organic"
                ? "border-emerald-600 text-emerald-700 bg-emerald-50/40"
                : "border-blue-600 text-blue-600 bg-blue-50/30";
            const withPageReset = <T,>(fn: (v: T) => void) => (v: T) => {
    fn(v);
    setPage(1);
  };

  return (
              <button
                key={tab.key}
                type="button"
                onClick={() => handleTabChange(tab.key)}
                className={`flex items-center justify-center gap-2 px-4 md:px-2 py-3 sm:py-3.5 text-xs sm:text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? activeCls
                    : "border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <MetaFiltersBar
          showCategoryControls={level !== "accounts" && level !== "organic"}
          lastSyncAt={filtersData?.meta_last_sync_at ?? null}
          syncDays={syncDays}
          syncing={syncing}
          search={search}
          statusFilter={statusFilter}
          categoryFilter={categoryFilter}
          includeHidden={includeHidden}
          onlyWithSales={onlyWithSales}
          preset={preset}
          startDate={startDate}
          endDate={endDate}
          adAccountId={adAccountId}
          productId={productId}
          accountOptions={accountOptions}
          productOptions={productOptions}
          onSyncDaysChange={setSyncDays}
          onSync={handleSync}
          onSearchChange={withPageReset(setSearch)}
          onStatusChange={withPageReset(setStatusFilter)}
          onCategoryChange={withPageReset(setCategoryFilter)}
          onToggleIncludeHidden={() => { toggleIncludeHidden(); setPage(1); }}
          onToggleOnlyWithSales={() => { toggleOnlyWithSales(); setPage(1); }}
          onPresetChange={withPageReset(setPreset)}
          onStartDateChange={withPageReset(setStartDate)}
          onEndDateChange={withPageReset(setEndDate)}
          onAdAccountChange={withPageReset(setAdAccountId)}
          onProductChange={withPageReset(setProductId)}
          visibleColumns={visibleColumns}
          columnOrder={columnOrder}
          onToggleColumn={handleToggleColumn}
          onReorderColumns={handleReorderColumns}
          onResetColumns={handleResetColumns}
          viewsSlot={
            level !== "organic" ? (
              <MetaViewsMenu
                views={allViews}
                activeViewId={activeViewId}
                onApplyView={(view) => {
                  applyView(view, handleApplyColumns);
                  setPage(1);
                  showToast(`Visão "${view.name}" aplicada.`, "success");
                }}
                onSaveView={(name) => {
                  const created = saveCurrentView(name, visibleColumns, columnOrder);
                  if (created) showToast(`Visão "${created.name}" salva com sucesso.`, "success");
                }}
                onDeleteView={(view) => {
                  deleteCustomView(view.id);
                  showToast(`Visão "${view.name}" excluída.`, "success");
                }}
              />
            ) : undefined
          }
        />

        {level === "organic" ? (
          <OrganicSalesPanel
            preset={preset}
            startDate={startDate}
            endDate={endDate}
            productId={productId}
            search={search}
          />
        ) : (
          <>
            <MetaDrillBreadcrumb
              level={level}
              drillCampaign={drillCampaign}
              drillAdSet={drillAdSet}
              onClearCampaign={() => {
                setDrillCampaign(null);
                setDrillAdSet(null);
                setPage(1);
              }}
              onClearAdSet={() => {
                setDrillAdSet(null);
                setPage(1);
              }}
            />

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
              columnOrder={columnOrder}
              onReorderColumns={handleReorderColumns}
              onSort={handleSort}
              onDrillDown={handleDrillDown}
              onToggleStatus={handleToggleStatus}
              onEditBudget={setBudgetTarget}
              onCycleCategory={handleCycleCategory}
              onToggleHidden={handleToggleHidden}
              onPreviewAd={setPreviewAd}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      <MetaSyncProgressModal isOpen={syncing} />

      <MetaAdPreviewModal ad={previewAd} onClose={() => setPreviewAd(null)} />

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
