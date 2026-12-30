import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Sidebar } from "../components/Sidebar";
import { Topbar } from "../components/Topbar";
import { User } from "../types/api";

const MOCK_USER: User = {
  id: 1,
  name: "Super Admin",
  email: "admin@lucroads.com",
  role: "super_admin",
  permissions: { all: true },
  is_active: true,
  created_at: "2026-12-30T00:00:00-03:00",
};

describe("Responsividade Mobile - Topbar e Sidebar Drawer", () => {
  it("renderiza botão hambúrguer na Topbar e dispara abertura do menu mobile", () => {
    const onOpen = vi.fn();
    render(<Topbar title="Dashboard - Meta Ads" onOpenMobileMenu={onOpen} />);

    const btn = screen.getByRole("button", { name: "Abrir menu" });
    fireEvent.click(btn);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("abre o drawer lateral mobile, permite navegar e fecha com botão X ou tecla ESC", () => {
    const onNavigate = vi.fn();
    const onCloseMobile = vi.fn();
    render(
      <Sidebar
        activePage="meta"
        onNavigate={onNavigate}
        user={MOCK_USER}
        onLogout={vi.fn()}
        mobileOpen
        onCloseMobile={onCloseMobile}
      />
    );

    expect(screen.getByRole("dialog", { name: "Menu de navegação" })).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("mobile-nav-item-resumo"));
    expect(onNavigate).toHaveBeenCalledWith("resumo");

    fireEvent.click(screen.getByRole("button", { name: "Fechar menu" }));
    expect(onCloseMobile).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCloseMobile).toHaveBeenCalledTimes(2);
  });

  it("exibe Servidor & Logs apenas para super_admin e oculta para admin e user", () => {
    const { rerender } = render(
      <Sidebar activePage="resumo" onNavigate={vi.fn()} user={MOCK_USER} onLogout={vi.fn()} />
    );
    expect(screen.getByTestId("nav-item-servidor")).toBeInTheDocument();

    rerender(
      <Sidebar
        activePage="resumo"
        onNavigate={vi.fn()}
        user={{ ...MOCK_USER, role: "admin" }}
        onLogout={vi.fn()}
      />
    );
    expect(screen.queryByTestId("nav-item-servidor")).not.toBeInTheDocument();
    expect(screen.getByTestId("nav-item-usuarios")).toBeInTheDocument();

    rerender(
      <Sidebar
        activePage="resumo"
        onNavigate={vi.fn()}
        user={{ ...MOCK_USER, role: "user", permissions: { resumo: true, servidor: true } }}
        onLogout={vi.fn()}
      />
    );
    expect(screen.queryByTestId("nav-item-servidor")).not.toBeInTheDocument();
  });
});
