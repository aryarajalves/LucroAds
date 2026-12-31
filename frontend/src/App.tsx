import React, { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

import { apiRequest, getStoredToken, setStoredToken } from "./lib/api";
import { PageKey, User } from "./types/api";
import { Sidebar } from "./components/Sidebar";
import { ToastProvider } from "./components/ToastProvider";
import { Topbar } from "./components/Topbar";
import { ConfiguracoesPage } from "./pages/ConfiguracoesPage";
import { LoginPage } from "./pages/LoginPage";
import { MetaPage } from "./pages/MetaPage";
import { ResetPasswordPage } from "./pages/ResetPasswordPage";
import { ResumoPage } from "./pages/ResumoPage";
import { ServidorLogsPage } from "./pages/ServidorLogsPage";
import { SpyPage } from "./pages/SpyPage";
import { UsuariosPage } from "./pages/UsuariosPage";

const PAGE_TITLES: Record<PageKey, string> = {
  resumo: "Dashboard - Principal",
  meta: "Dashboard - Meta Ads",
  espiao: "Espião de Anúncios",
  usuarios: "Gestão de Usuários",
  configuracoes: "Configurações",
  servidor: "Servidor & Logs",
};

const ACTIVE_PAGE_STORAGE_KEY = "utmfy_active_page";
const VALID_PAGES: PageKey[] = ["resumo", "meta", "espiao", "usuarios", "configuracoes", "servidor"];

function getInitialPage(): PageKey {
  const saved = localStorage.getItem(ACTIVE_PAGE_STORAGE_KEY) as PageKey | null;
  if (saved && VALID_PAGES.includes(saved)) {
    return saved;
  }
  return "resumo";
}

function canUserAccessPage(user: User, page: PageKey): boolean {
  if (user.role === "super_admin") return true;
  if (page === "servidor") return false;
  if (page === "usuarios") return user.role === "admin";
  if (user.permissions && page in user.permissions) {
    return Boolean(user.permissions[page]);
  }
  return true;
}

const AppShell: React.FC = () => {
  const [isResetRoute, setIsResetRoute] = useState(
    () => window.location.pathname === "/redefinir-senha"
  );
  const [user, setUser] = useState<User | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [activePage, setActivePage] = useState<PageKey>(getInitialPage);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleNavigate = (page: PageKey) => {
    setActivePage(page);
    setMobileMenuOpen(false);
    if (!window.location.search.includes("__ui_audit=1")) {
      localStorage.setItem(ACTIVE_PAGE_STORAGE_KEY, page);
    }
  };

  useEffect(() => {
    if (user && !canUserAccessPage(user, activePage)) {
      setActivePage("resumo");
    }
  }, [user, activePage]);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setCheckingAuth(false);
      return;
    }
    apiRequest<User>("/api/auth/me")
      .then(setUser)
      .catch(() => {
        setStoredToken(null);
        setUser(null);
      })
      .finally(() => setCheckingAuth(false));
  }, []);

  useEffect(() => {
    const onUnauthorized = () => setUser(null);
    window.addEventListener("utmfy:unauthorized", onUnauthorized);
    return () => window.removeEventListener("utmfy:unauthorized", onUnauthorized);
  }, []);

  const handleLogout = () => {
    setStoredToken(null);
    setUser(null);
  };

  if (isResetRoute) {
    return (
      <ResetPasswordPage
        onBackToLogin={() => {
          window.history.replaceState({}, "", "/");
          setIsResetRoute(false);
        }}
      />
    );
  }

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-400 gap-2">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span className="text-sm">Carregando...</span>
      </div>
    );
  }

  if (!user) {
    return <LoginPage onSuccess={setUser} />;
  }

  return (
    <div className="h-dvh w-full overflow-hidden flex bg-[#f5f7fb]">
      <Sidebar
        activePage={activePage}
        onNavigate={handleNavigate}
        user={user}
        onLogout={handleLogout}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />
      <div className="flex-1 flex flex-col min-w-0 h-dvh overflow-hidden">
        <Topbar
          title={PAGE_TITLES[activePage]}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />
        <main className="flex-1 p-3 sm:p-5 lg:p-6 overflow-y-auto overflow-x-hidden">
          {activePage === "resumo" && <ResumoPage />}
          {activePage === "meta" && <MetaPage onNavigate={handleNavigate} />}
          {activePage === "espiao" && <SpyPage userRole={user.role} />}
          {activePage === "usuarios" && <UsuariosPage />}
          {activePage === "configuracoes" && <ConfiguracoesPage userRole={user.role} />}
          {activePage === "servidor" && <ServidorLogsPage />}
        </main>
      </div>
    </div>
  );
};

export const App: React.FC = () => (
  <ToastProvider>
    <AppShell />
  </ToastProvider>
);

export default App;
