import React, { useCallback, useEffect, useState } from "react";
import { KeyRound, Loader2, Pencil, Search, Trash2, UserPlus } from "lucide-react";

import { apiRequest } from "../lib/api";
import { PaginatedResponse, User } from "../types/api";
import { ConfirmModal } from "../components/ConfirmModal";
import { ResetLinkData, ResetPasswordLinkModal } from "../components/ResetPasswordLinkModal";
import { SearchableSelect } from "../components/SearchableSelect";
import { useToast } from "../components/ToastProvider";
import { UserFormModal } from "../components/UserFormModal";

const ROLE_FILTER_OPTIONS = [
  { value: "all", label: "Todos os perfis" },
  { value: "super_admin", label: "Super Admin" },
  { value: "admin", label: "Admin" },
  { value: "user", label: "Usuário" },
];

const SORT_OPTIONS = [
  { value: "recent", label: "Mais recentes primeiro" },
  { value: "oldest", label: "Mais antigos primeiro" },
  { value: "name", label: "Nome (A-Z)" },
];

const ROLE_BADGE: Record<string, { label: string; cls: string }> = {
  super_admin: { label: "Super Admin", cls: "bg-red-50 text-red-700 border border-red-200" },
  admin: { label: "Admin", cls: "bg-blue-50 text-blue-700 border border-blue-200" },
  user: { label: "Usuário", cls: "bg-slate-100 text-slate-700 border border-slate-200" },
};

function formatCreatedDate(iso?: string | null): string {
  if (!iso) return "-";
  try {
    return new Date(iso).toLocaleDateString("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  } catch {
    return "-";
  }
}

export const UsuariosPage: React.FC = () => {
  const { showToast } = useToast();
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [sort, setSort] = useState("recent");
  const [page, setPage] = useState(1);

  const [data, setData] = useState<PaginatedResponse<User> | null>(null);
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [resettingUserId, setResettingUserId] = useState<number | null>(null);
  const [resetLinkData, setResetLinkData] = useState<ResetLinkData | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams({
      sort,
      page: String(page),
      limit: "20",
    });
    if (search.trim()) params.set("search", search.trim());
    if (roleFilter !== "all") params.set("role", roleFilter);

    apiRequest<PaginatedResponse<User>>(`/api/users?${params.toString()}`)
      .then(setData)
      .catch((err) => showToast(err instanceof Error ? err.message : "Erro ao carregar usuários.", "error"))
      .finally(() => setLoading(false));
  }, [search, roleFilter, sort, page, showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/users/${deleteTarget.id}`, { method: "DELETE" });
      showToast("Usuário excluído com sucesso!", "success");
      setDeleteTarget(null);
      load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao excluir usuário.", "error");
    } finally {
      setDeleting(false);
    }
  };

  const handleGenerateResetLink = async (u: User) => {
    setResettingUserId(u.id);
    try {
      const res = await apiRequest<ResetLinkData>(`/api/users/${u.id}/reset-password-link`, {
        method: "POST",
      });
      setResetLinkData(res);
      showToast(`Link de redefinição gerado para ${u.name}!`, "success");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Erro ao gerar link de redefinição.",
        "error"
      );
    } finally {
      setResettingUserId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho (inspirado na imagem 2) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Gestão de Usuários</h2>
          <p className="text-sm text-slate-500">
            Gerencie o acesso da equipe e defina o que cada perfil pode visualizar.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingUser(null);
            setFormOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium shadow-sm transition-colors"
        >
          <UserPlus className="w-4 h-4" />
          Criar Usuário
        </button>
      </div>

      {/* Filtros e busca */}
      <div className="bg-white rounded-xl border border-slate-200/80 p-4 space-y-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            autoComplete="off"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Buscar usuário por nome, e-mail ou telefone..."
            className="w-full rounded-lg border border-slate-200 pl-10 pr-4 py-2 text-sm outline-none focus:border-blue-500"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <SearchableSelect
            label="Perfil"
            value={roleFilter}
            options={ROLE_FILTER_OPTIONS}
            onChange={(v) => {
              setRoleFilter(v);
              setPage(1);
            }}
          />
          <SearchableSelect
            label="Ordenar"
            value={sort}
            options={SORT_OPTIONS}
            onChange={(v) => {
              setSort(v);
              setPage(1);
            }}
          />
        </div>
      </div>

      {/* Tabela de Usuários */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 font-semibold">Nome</th>
                <th className="px-4 py-3 font-semibold">E-mail</th>
                <th className="px-4 py-3 font-semibold">WhatsApp</th>
                <th className="px-4 py-3 font-semibold">Perfil</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Cadastrado em</th>
                <th className="px-4 py-3 font-semibold text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    <Loader2 className="w-5 h-5 animate-spin inline mr-2" />
                    Carregando usuários...
                  </td>
                </tr>
              ) : !data || data.items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    Nenhum usuário encontrado.
                  </td>
                </tr>
              ) : (
                data.items.map((u) => {
                  const badge = ROLE_BADGE[u.role] || ROLE_BADGE.user;
                  const isSuperAdmin = u.role === "super_admin";
                  const initial = (u.name || u.email || "U").charAt(0).toUpperCase();
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`w-8 h-8 rounded-full font-semibold text-xs flex items-center justify-center shrink-0 ${
                              isSuperAdmin
                                ? "bg-blue-600 text-white"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {initial}
                          </div>
                          <span className="font-medium text-slate-800">{u.name}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{u.email}</td>
                      <td className="px-4 py-3 text-slate-600">{u.whatsapp || "-"}</td>
                      <td className="px-4 py-3">
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${
                            u.is_active
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              u.is_active ? "bg-emerald-500" : "bg-slate-400"
                            }`}
                          />
                          {u.is_active ? "Ativo" : "Inativo"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-500 text-xs">
                        {formatCreatedDate(u.created_at)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {isSuperAdmin ? (
                          <span className="text-xs italic text-slate-400">Protegido</span>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={resettingUserId === u.id}
                              onClick={() => handleGenerateResetLink(u)}
                              title="Gerar link para o usuário redefinir a senha"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-xs font-medium text-blue-700 disabled:opacity-60"
                            >
                              {resettingUserId === u.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <KeyRound className="w-3.5 h-3.5" />
                              )}
                              Redefinir senha
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingUser(u);
                                setFormOpen(true);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(u)}
                              aria-label={`Excluir usuário ${u.name}`}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {data && data.total_pages > 1 && (
          <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>
              Página {data.page} de {data.total_pages} ({data.total} usuários)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
              >
                Anterior
              </button>
              <button
                type="button"
                disabled={page >= data.total_pages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
              >
                Próxima
              </button>
            </div>
          </div>
        )}
      </div>

      <UserFormModal
        isOpen={formOpen}
        editingUser={editingUser}
        onClose={() => setFormOpen(false)}
        onSaved={load}
      />

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Excluir usuário"
        description={`Tem certeza que deseja excluir o usuário "${deleteTarget?.name ?? ""}" (${deleteTarget?.email ?? ""})? Esta ação não pode ser desfeita.`}
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <ResetPasswordLinkModal data={resetLinkData} onClose={() => setResetLinkData(null)} />
    </div>
  );
};
