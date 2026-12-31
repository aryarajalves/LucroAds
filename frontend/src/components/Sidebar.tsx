import React, { useEffect, useState } from "react";
import {
  BarChart3,
  Facebook,
  LayoutDashboard,
  LogOut,
  Radar,
  Server,
  Settings,
  Users,
  X,
} from "lucide-react";

import { PageKey, User } from "../types/api";
import { ConfirmModal } from "./ConfirmModal";

interface SidebarProps {
  activePage: PageKey;
  onNavigate: (page: PageKey) => void;
  user: User;
  onLogout: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

interface NavItem {
  key: PageKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
  superAdminOnly?: boolean;
}

interface NavCategory {
  title: string;
  items: NavItem[];
}

const NAV_CATEGORIES: NavCategory[] = [
  {
    title: "Análise",
    items: [
      { key: "resumo", label: "Resumo", icon: LayoutDashboard },
      { key: "meta", label: "Meta", icon: Facebook },
      { key: "espiao", label: "Espião", icon: Radar },
    ],
  },
  {
    title: "Administração",
    items: [
      { key: "usuarios", label: "Gestão de Usuários", icon: Users, adminOnly: true },
      { key: "configuracoes", label: "Configurações", icon: Settings },
      { key: "servidor", label: "Servidor & Logs", icon: Server, superAdminOnly: true },
    ],
  },
];

const ROLE_LABELS: Record<string, string> = {
  super_admin: "Super Admin",
  admin: "Admin",
  user: "Usuário",
};

export const Sidebar: React.FC<SidebarProps> = ({
  activePage,
  onNavigate,
  user,
  onLogout,
  mobileOpen = false,
  onCloseMobile,
}) => {
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);
  const initial = (user.name || user.email || "U").charAt(0).toUpperCase();

  useEffect(() => {
    if (!mobileOpen || !onCloseMobile) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseMobile();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen, onCloseMobile]);

  const canSeeItem = (item: NavItem): boolean => {
    if (user.role === "super_admin") return true;
    if (item.superAdminOnly) return false;
    if (item.adminOnly) return user.role === "admin";
    if (user.permissions && item.key in user.permissions) {
      return Boolean(user.permissions[item.key]);
    }
    return true;
  };

  const visibleCategories = NAV_CATEGORIES.map((cat) => ({
    ...cat,
    items: cat.items.filter(canSeeItem),
  })).filter((cat) => cat.items.length > 0);

  const renderSidebarBody = (isMobileDrawer: boolean) => (
    <aside
      className={`${
        isMobileDrawer
          ? "w-64 max-w-[82vw] h-full shadow-2xl"
          : "hidden lg:flex w-56 min-w-[14rem] max-w-[14rem] h-dvh border-r border-slate-200/80 shrink-0"
      } bg-white flex flex-col overflow-hidden`}
    >
      <div className="h-14 lg:h-16 px-5 flex items-center justify-between gap-2.5 border-b border-slate-100 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-700 to-blue-500 flex items-center justify-center text-white font-bold shadow-sm">
            <BarChart3 className="w-5 h-5" />
          </div>
          <span className="text-lg font-bold tracking-tight text-slate-900">LucroAds</span>
        </div>
        {isMobileDrawer && onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Fechar menu"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <nav className="flex-1 px-3 py-4 flex flex-col gap-5 overflow-y-auto">
        {visibleCategories.map((category, idx) => (
          <div key={category.title} className={idx > 0 ? "pt-4 border-t border-slate-100" : ""}>
            <p className="px-3.5 mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {category.title}
            </p>
            <div className="flex flex-col gap-1">
              {category.items.map((item) => {
                const Icon = item.icon;
                const isActive = activePage === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    data-testid={isMobileDrawer ? `mobile-nav-item-${item.key}` : `nav-item-${item.key}`}
                    data-audit-nav-item={isMobileDrawer ? undefined : item.key}
                    onClick={() => onNavigate(item.key)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-all cursor-pointer ${
                      isActive
                        ? "bg-gradient-to-r from-blue-600 to-blue-500 text-white shadow-sm"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${isActive ? "text-white" : "text-slate-500"}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Bloco do usuário no canto inferior esquerdo */}
      <div className="p-3 border-t border-slate-100">
        <div className="flex items-center justify-between gap-2 px-2 py-2 rounded-lg bg-slate-50/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-blue-600 text-white font-semibold text-xs flex items-center justify-center shrink-0">
              {initial}
            </div>
            <div className="min-w-0 leading-tight">
              <div className="text-xs font-semibold text-slate-800 truncate">{user.name}</div>
              <div className="text-[11px] text-slate-500 truncate">
                {ROLE_LABELS[user.role] || user.role}
              </div>
            </div>
          </div>
          <button
            type="button"
            data-audit-ignore="true"
            onClick={() => setConfirmLogoutOpen(true)}
            title="Sair"
            aria-label="Sair da conta"
            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors shrink-0 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {renderSidebarBody(false)}

      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menu de navegação"
          className="fixed inset-0 z-50 lg:hidden flex bg-slate-900/60 backdrop-blur-[1px]"
        >
          {renderSidebarBody(true)}
          <div className="flex-1" />
        </div>
      )}

      <ConfirmModal
        isOpen={confirmLogoutOpen}
        title="Sair da conta"
        description="Tem certeza que deseja encerrar sua sessão e voltar para a tela de login?"
        confirmLabel="Sair"
        cancelLabel="Cancelar"
        onConfirm={() => {
          setConfirmLogoutOpen(false);
          onLogout();
        }}
        onCancel={() => setConfirmLogoutOpen(false)}
      />
    </>
  );
};
