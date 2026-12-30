import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ConfirmModal } from "../components/ConfirmModal";
import { DailyEvolutionChart } from "../components/DailyEvolutionChart";
import { MetaBudgetModal } from "../components/MetaBudgetModal";
import { DEFAULT_META_COLUMNS, MetaColumnsMenu } from "../components/MetaColumnsMenu";
import { MetaSyncProgressModal } from "../components/MetaSyncProgressModal";
import { ResetPasswordLinkModal } from "../components/ResetPasswordLinkModal";
import { SearchableSelect } from "../components/SearchableSelect";
import { Sidebar } from "../components/Sidebar";
import { Topbar } from "../components/Topbar";
import { AuditProgressModal } from "../components/infra/AuditProgressModal";
import { UserFormModal } from "../components/UserFormModal";
import { isSafeButtonToClick } from "../lib/uiAuditRunner";
import { LoginPage } from "../pages/LoginPage";
import { UtmsPage } from "../pages/UtmsPage";

describe("ConfirmModal (regras de exclusão segura)", () => {
  it("não fecha ao clicar no backdrop, fecha com ESC e possui apenas 1 botão Cancelar", () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();

    render(
      <ConfirmModal
        isOpen={true}
        title="Excluir despesa"
        description="Tem certeza que deseja excluir?"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );

    const dialog = screen.getByRole("dialog");
    fireEvent.click(dialog);
    expect(onCancel).not.toHaveBeenCalled();

    // Deve haver exatamente 2 botões: Cancelar e Excluir (sem X duplicado)
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(2);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText("Excluir"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});

describe("SearchableSelect (dropdown pesquisável em portal)", () => {
  it("filtra opções ao digitar e seleciona o item escolhido", () => {
    const onChange = vi.fn();
    const options = [
      { value: "today", label: "Hoje" },
      { value: "yesterday", label: "Ontem" },
      { value: "last_7d", label: "Últimos 7 dias" },
    ];

    render(
      <SearchableSelect
        label="Período"
        value="today"
        options={options}
        onChange={onChange}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Hoje/i }));
    const searchInput = screen.getByPlaceholderText("Filtrar...");
    fireEvent.change(searchInput, { target: { value: "Ontem" } });

    expect(screen.queryByText("Últimos 7 dias")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Ontem"));
    expect(onChange).toHaveBeenCalledWith("yesterday");
  });

  it("abre diretamente na posição do botão trigger sem piscar em (0, 0)", () => {
    render(
      <SearchableSelect
        label="Tipo"
        value="admin"
        options={[
          { value: "user", label: "Usuário" },
          { value: "admin", label: "Admin" },
        ]}
        onChange={vi.fn()}
      />
    );

    const trigger = screen.getByRole("button", { name: /Admin/i });
    vi.spyOn(trigger, "getBoundingClientRect").mockReturnValue({
      x: 250,
      y: 300,
      top: 300,
      bottom: 340,
      left: 250,
      right: 570,
      width: 320,
      height: 40,
      toJSON: () => ({}),
    });

    fireEvent.click(trigger);
    const menu = screen.getByTestId("searchable-select-menu");
    expect(menu.style.left).toBe("250px");
    expect(menu.style.top).toBe("344px");
    expect(menu.style.width).toBe("320px");
  });
});

const MOCK_USER = {
  id: 1,
  name: "Super Admin",
  email: "admin@utmfy.local",
  role: "super_admin",
  permissions: {},
  is_active: true,
};

describe("Topbar e Sidebar", () => {
  it("exige confirmação no pop-up antes de efetuar logout pela Sidebar", () => {
    const onLogout = vi.fn();
    render(
      <Sidebar
        activePage="resumo"
        onNavigate={vi.fn()}
        user={MOCK_USER}
        onLogout={onLogout}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Sair da conta/i }));
    expect(onLogout).not.toHaveBeenCalled();
    expect(screen.getByText("Sair da conta")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sair" }));
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it("exibe apenas o menu enxuto da Opção A na Sidebar e remove badge PT-BR da Topbar", () => {
    render(
      <>
        <Sidebar
          activePage="resumo"
          onNavigate={vi.fn()}
          user={MOCK_USER}
          onLogout={vi.fn()}
        />
        <Topbar title="Dashboard - Principal" />
      </>
    );
    expect(screen.getByText("Análise")).toBeInTheDocument();
    expect(screen.getByText("Administração")).toBeInTheDocument();
    expect(screen.getByText("Resumo")).toBeInTheDocument();
    expect(screen.getByText("Meta")).toBeInTheDocument();
    expect(screen.getByText("Gestão de Usuários")).toBeInTheDocument();
    expect(screen.getByText("Configurações")).toBeInTheDocument();
    expect(screen.getByText("Servidor & Logs")).toBeInTheDocument();
    expect(screen.queryByText("Pedidos")).not.toBeInTheDocument();
    expect(screen.queryByText(/Canais Futuros/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Despesas/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/PT-BR/i)).not.toBeInTheDocument();
  });
});

describe("UserFormModal", () => {
  it("renderiza checklist de senha forte e alterna visibilidade da senha", () => {
    render(
      <UserFormModal
        isOpen={true}
        editingUser={null}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />
    );

    expect(screen.getByText("Criar Novo Usuário")).toBeInTheDocument();
    expect(screen.getByText("No mínimo 12 caracteres")).toBeInTheDocument();

    const passInput = screen.getByPlaceholderText("Mínimo 12 caracteres seguros") as HTMLInputElement;
    expect(passInput.type).toBe("password");
    fireEvent.click(screen.getByRole("button", { name: /Mostrar senha/i }));
    expect(passInput.type).toBe("text");
  });
});

describe("LoginPage", () => {
  it("alterna a visibilidade da senha ao clicar no ícone de olho e renderiza a imagem 3D", () => {
    render(<LoginPage onSuccess={vi.fn()} />);

    const passwordInput = screen.getByLabelText("Senha") as HTMLInputElement;
    expect(passwordInput.type).toBe("password");

    const toggleBtn = screen.getByRole("button", { name: /Mostrar senha/i });
    fireEvent.click(toggleBtn);
    expect(passwordInput.type).toBe("text");

    fireEvent.click(screen.getByRole("button", { name: /Ocultar senha/i }));
    expect(passwordInput.type).toBe("password");

    const heroImg = screen.getByAltText(/Ilustração 3D LucroAds/i);
    expect(heroImg).toHaveAttribute("src", "/login-hero-3d.jpg");
  });
});

describe("Auditoria de UI (isSafeButtonToClick e AuditProgressModal)", () => {
  it("bloqueia botões destrutivos/mutação e libera abas seguras", () => {
    const safeTab = document.createElement("button");
    safeTab.type = "button";
    safeTab.textContent = "Campanhas";
    expect(isSafeButtonToClick(safeTab)).toBe(true);

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.textContent = "Excluir";
    expect(isSafeButtonToClick(deleteBtn)).toBe(false);

    const submitBtn = document.createElement("button");
    submitBtn.type = "submit";
    submitBtn.textContent = "Salvar";
    expect(isSafeButtonToClick(submitBtn)).toBe(false);

    const ignoredBtn = document.createElement("button");
    ignoredBtn.type = "button";
    ignoredBtn.setAttribute("data-audit-ignore", "true");
    ignoredBtn.textContent = "Voltar";
    expect(isSafeButtonToClick(ignoredBtn)).toBe(false);
  });

  it("renderiza AuditProgressModal com cronômetro e lista de telas testadas", () => {
    render(
      <AuditProgressModal
        isOpen={true}
        step={2}
        stepLabel="Varrendo telas..."
        sections={[
          {
            section_id: "resumo",
            label: "Resumo",
            buttons_tested: 4,
            duration_ms: 150,
            status: "ok",
            errors: [],
          },
        ]}
      />
    );

    expect(screen.getByText("Executando Auditoria da Plataforma")).toBeInTheDocument();
    expect(screen.getByTestId("audit-chronometer")).toBeInTheDocument();
    expect(screen.getByText("Resumo")).toBeInTheDocument();
  });

  it("renderiza MetaSyncProgressModal com cronômetro enquanto sincroniza", () => {
    render(<MetaSyncProgressModal isOpen={true} />);
    expect(screen.getByText("Sincronizando Meta Ads")).toBeInTheDocument();
    expect(screen.getByTestId("meta-sync-chronometer")).toBeInTheDocument();
  });
});

describe("Evolução 3 (MetaBudgetModal e DailyEvolutionChart)", () => {
  it("valida orçamento mínimo, envia valor em centavos e não fecha clicando fora", () => {
    const onClose = vi.fn();
    const onConfirm = vi.fn();

    render(
      <MetaBudgetModal
        isOpen={true}
        entityName="Campanha Teste"
        levelLabel="Campanha"
        currentBudgetCents={5000}
        saving={false}
        onClose={onClose}
        onConfirm={onConfirm}
      />
    );

    const dialog = screen.getByRole("dialog");
    fireEvent.click(dialog);
    expect(onClose).not.toHaveBeenCalled();

    const input = screen.getByLabelText(/Novo orçamento diário/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "0,50" } });
    fireEvent.click(screen.getByRole("button", { name: /Salvar na Meta/i }));
    expect(screen.getByText(/pelo menos R\$ 1,00/i)).toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "125,50" } });
    fireEvent.click(screen.getByRole("button", { name: /Salvar na Meta/i }));
    expect(onConfirm).toHaveBeenCalledWith(12550);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("renderiza estado vazio e gráfico com série diária no DailyEvolutionChart", () => {
    const { rerender } = render(
      <DailyEvolutionChart
        series={[
          { date: "2026-12-28", label: "28/12", spend_cents: 0, revenue_cents: 0, profit_cents: 0 },
        ]}
      />
    );
    expect(screen.getByText(/Sem movimentação financeira/i)).toBeInTheDocument();

    rerender(
      <DailyEvolutionChart
        series={[
          { date: "2026-12-27", label: "27/12", spend_cents: 5000, revenue_cents: 15000, profit_cents: 10000 },
          { date: "2026-12-28", label: "28/12", spend_cents: 8000, revenue_cents: 24000, profit_cents: 16000 },
        ]}
      />
    );
    expect(screen.getByText(/Evolução Diária/i)).toBeInTheDocument();
    expect(screen.getByText("27/12")).toBeInTheDocument();
    expect(screen.getByText("28/12")).toBeInTheDocument();
  });

  it("renderiza UtmsPage com parâmetros da Meta e script React para Quiz copiáveis", () => {
    render(<UtmsPage />);
    expect(screen.getByText(/Código de UTM Padrão para Meta Ads/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Copiar parâmetros da Meta/i })).toBeInTheDocument();
    expect(screen.getByText(/Script de Repasse de UTMs para Quiz/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Copiar script React/i })).toBeInTheDocument();
  });

  it("renderiza ResetPasswordLinkModal com link completo, botão copiar e link do WhatsApp", () => {
    render(
      <ResetPasswordLinkModal
        data={{
          token: "tok_abc_1234567890123456",
          reset_path: "/redefinir-senha?token=tok_abc_1234567890123456",
          expires_at: "2026-12-30T21:40:00-03:00",
          user_name: "Jordão",
          user_email: "jordao@gmail.com",
          whatsapp: "+55 48 8866-8693",
        }}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByText("Link de Redefinição de Senha")).toBeInTheDocument();
    expect(screen.getByText("Jordão")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Copiar Link/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Enviar no WhatsApp/i })).toHaveAttribute(
      "href",
      expect.stringContaining("https://wa.me/554888668693")
    );
  });

  it("abre MetaColumnsMenu, alterna coluna e restaura padrão", () => {
    const onToggle = vi.fn();
    const onReset = vi.fn();
    render(
      <MetaColumnsMenu
        visibleColumns={DEFAULT_META_COLUMNS}
        onToggleColumn={onToggle}
        onResetDefaults={onReset}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /Colunas/i }));
    fireEvent.click(screen.getByRole("button", { name: /Impressões/i }));
    expect(onToggle).toHaveBeenCalledWith("impressions");
    fireEvent.click(screen.getByRole("button", { name: /Padrão/i }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});
