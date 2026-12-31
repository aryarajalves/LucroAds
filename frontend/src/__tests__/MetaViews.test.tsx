import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  DEFAULT_META_COLUMN_ORDER,
  DEFAULT_META_COLUMNS,
} from "../components/MetaColumnsMenu";
import { MetaViewsMenu } from "../components/MetaViewsMenu";
import {
  BUILTIN_META_VIEWS,
  loadCustomMetaViews,
  loadSavedMetaFilters,
  META_FILTERS_STORAGE_KEY,
  META_VIEWS_STORAGE_KEY,
  useMetaViews,
} from "../hooks/useMetaViews";

function HookHarness() {
  const {
    filters,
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

  return (
    <div>
      <span data-testid="status">{filters.statusFilter}</span>
      <span data-testid="category">{filters.categoryFilter}</span>
      <span data-testid="hidden">{String(filters.includeHidden)}</span>
      <span data-testid="only-sales">{String(filters.onlyWithSales)}</span>
      <button type="button" onClick={() => setStatusFilter("ACTIVE")}>
        AtivarStatus
      </button>
      <button type="button" onClick={() => setCategoryFilter("sales")}>
        AtivarVendas
      </button>
      <button type="button" onClick={toggleIncludeHidden}>
        ToggleOcultas
      </button>
      <button type="button" onClick={toggleOnlyWithSales}>
        ToggleSoVendas
      </button>
      <MetaViewsMenu
        views={allViews}
        activeViewId={activeViewId}
        onApplyView={(v) => applyView(v, vi.fn())}
        onSaveView={(name) =>
          saveCurrentView(
            name,
            { ...DEFAULT_META_COLUMNS, hook_rate: true },
            DEFAULT_META_COLUMN_ORDER
          )
        }
        onDeleteView={(v) => deleteCustomView(v.id)}
      />
    </div>
  );
}

describe("Etapa 1 — Memorização de filtros e Visões Personalizadas", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("persiste filtros automaticamente no localStorage e sanitiza dados inválidos", () => {
    const { unmount } = render(<HookHarness />);

    fireEvent.click(screen.getByText("AtivarStatus"));
    fireEvent.click(screen.getByText("AtivarVendas"));
    fireEvent.click(screen.getByText("ToggleSoVendas"));

    expect(screen.getByTestId("status")).toHaveTextContent("ACTIVE");
    expect(screen.getByTestId("category")).toHaveTextContent("sales");
    expect(screen.getByTestId("only-sales")).toHaveTextContent("true");

    unmount();

    const restored = loadSavedMetaFilters();
    expect(restored).toEqual({
      statusFilter: "ACTIVE",
      categoryFilter: "sales",
      includeHidden: false,
      onlyWithSales: true,
    });

    // Sanitização contra JSON corrompido ou valores inválidos
    localStorage.setItem(
      META_FILTERS_STORAGE_KEY,
      JSON.stringify({ statusFilter: "HACK", categoryFilter: "INVALID", onlyWithSales: 1 })
    );
    expect(loadSavedMetaFilters()).toEqual({
      statusFilter: "ALL",
      categoryFilter: "ALL",
      includeHidden: false,
      onlyWithSales: true,
    });
  });

  it("permite salvar, aplicar em 1 clique e excluir visão personalizada com pop-up de confirmação", () => {
    render(<HookHarness />);

    // Aplica visão pronta "Análise de Vídeo"
    fireEvent.click(screen.getByRole("button", { name: /Visões/i }));
    fireEvent.click(screen.getByText("Análise de Vídeo"));
    expect(screen.getByTestId("status")).toHaveTextContent("ACTIVE");
    expect(screen.getByTestId("category")).toHaveTextContent("sales");

    // Salva nova visão personalizada
    fireEvent.click(screen.getByRole("button", { name: /Análise de Vídeo/i }));
    fireEvent.click(screen.getByText("Salvar atual"));

    const nameInput = screen.getByLabelText("Nome da visão");
    fireEvent.change(nameInput, { target: { value: "Escala Manhã" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar visão" }));

    expect(loadCustomMetaViews().some((v) => v.name === "Escala Manhã")).toBe(true);
    expect(screen.getByRole("button", { name: /Escala Manhã/i })).toBeInTheDocument();

    // Exclui a visão personalizada passando pelo pop-up de confirmação obrigatório
    fireEvent.click(screen.getByRole("button", { name: /Escala Manhã/i }));
    fireEvent.click(screen.getByLabelText("Excluir visão Escala Manhã"));

    expect(screen.getByText("Excluir visão salva?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Excluir visão" }));

    expect(loadCustomMetaViews()).toHaveLength(0);
    expect(BUILTIN_META_VIEWS.length).toBeGreaterThanOrEqual(3);

    // Garante que JSON corrompido nas visões não quebra o carregamento
    localStorage.setItem(META_VIEWS_STORAGE_KEY, "{invalido");
    expect(loadCustomMetaViews()).toEqual([]);
  });
});
