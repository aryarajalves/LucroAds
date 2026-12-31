import React, { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Ban, Loader2, Search, Unlock, X } from "lucide-react";

import { apiRequest, formatDateTimeBR } from "../lib/api";
import { PaginatedResponse } from "../types/api";
import { ConfirmModal } from "./ConfirmModal";
import { useToast } from "./ToastProvider";

export interface SpyBlockedAdvertiserItem {
  id: number;
  page_name: string;
  normalized_name: string;
  page_id: string | null;
  reason: string | null;
  created_at: string | null;
}

interface SpyBlacklistModalProps {
  isOpen: boolean;
  onClose: () => void;
  onChanged: () => void;
}

export const SpyBlacklistModal: React.FC<SpyBlacklistModalProps> = ({
  isOpen,
  onClose,
  onChanged,
}) => {
  const { showToast } = useToast();
  const [items, setItems] = useState<SpyBlockedAdvertiserItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [unblockTarget, setUnblockTarget] = useState<SpyBlockedAdvertiserItem | null>(null);
  const [unblocking, setUnblocking] = useState(false);

  const loadList = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (search.trim()) params.set("search", search.trim());
    return apiRequest<PaginatedResponse<SpyBlockedAdvertiserItem>>(
      `/api/spy/blacklist?${params.toString()}`
    )
      .then((res) => {
        setItems(res.items);
        setTotal(res.total);
        setTotalPages(Math.max(1, res.total_pages || 1));
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : "Erro ao carregar Blacklist.", "error");
      })
      .finally(() => setLoading(false));
  }, [page, limit, search, showToast]);

  useEffect(() => {
    if (!isOpen) return;
    loadList();
  }, [isOpen, loadList]);

  useEffect(() => {
    if (!isOpen) {
      setPage(1);
      setSearch("");
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !unblockTarget) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, unblockTarget, onClose]);

  const handleConfirmUnblock = async () => {
    if (!unblockTarget) return;
    setUnblocking(true);
    try {
      await apiRequest(`/api/spy/blacklist/${unblockTarget.id}`, { method: "DELETE" });
      showToast(`"${unblockTarget.page_name}" removido da Blacklist!`, "success");
      setUnblockTarget(null);
      if (items.length === 1 && page > 1) {
        setPage((p) => Math.max(1, p - 1));
      } else {
        await loadList();
      }
      onChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao desbloquear anunciante.", "error");
    } finally {
      setUnblocking(false);
    }
  };

  if (!isOpen) return null;

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-[9000] flex items-center justify-center bg-slate-900/60 backdrop-blur-[1px] p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="spy-blacklist-modal-title"
      >
        <div className="bg-white rounded-xl shadow-2xl border border-slate-200 max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-red-50 text-red-600 flex items-center justify-center">
                <Ban className="w-4 h-4" />
              </div>
              <div>
                <h3 id="spy-blacklist-modal-title" className="text-base font-semibold text-slate-900">
                  Blacklist de Anunciantes ({total})
                </h3>
                <p className="text-xs text-slate-500">
                  Anunciantes bloqueados são ocultados automaticamente das novas buscas no Explorar.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-4 overflow-y-auto flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  name="spy_blacklist_search"
                  autoComplete="off"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Filtrar bloqueados por nome ou motivo..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-700 outline-none focus:border-blue-500"
                />
              </div>
              <select
                aria-label="Itens por página na Blacklist"
                value={limit}
                onChange={(e) => {
                  setLimit(Number(e.target.value));
                  setPage(1);
                }}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 outline-none focus:border-blue-500"
              >
                <option value={10}>10 / pág</option>
                <option value={20}>20 / pág</option>
                <option value={50}>50 / pág</option>
              </select>
            </div>

            {loading ? (
              <div className="py-10 text-center text-slate-400 text-xs">
                <Loader2 className="w-5 h-5 animate-spin inline mr-2" />
                Carregando Blacklist...
              </div>
            ) : items.length === 0 ? (
              <div className="py-10 text-center text-slate-400 text-xs space-y-1">
                <Ban className="w-7 h-7 mx-auto opacity-40" />
                <p className="font-medium text-slate-600">Nenhum anunciante bloqueado.</p>
                <p>Use o botão &quot;Bloquear&quot; na linha de qualquer anunciante no Explorar.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl overflow-hidden">
                {items.map((row) => (
                  <div
                    key={row.id}
                    className="px-4 py-3 bg-white hover:bg-slate-50/70 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">{row.page_name}</p>
                      <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5 flex-wrap">
                        {row.reason && (
                          <span className="px-2 py-0.5 rounded bg-red-50 text-red-700 font-medium">
                            {row.reason}
                          </span>
                        )}
                        {row.created_at && <span>Bloqueado em {formatDateTimeBR(row.created_at)}</span>}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setUnblockTarget(row)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 hover:border-emerald-200 hover:text-emerald-700 text-xs font-medium text-slate-700 cursor-pointer shrink-0 transition-colors"
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      Desbloquear
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="px-6 py-3.5 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>
                Página <strong>{page}</strong> de <strong>{totalPages}</strong> ({total}{" "}
                {total === 1 ? "anunciante" : "anunciantes"})
              </span>
              <div className="inline-flex items-center gap-1 ml-1">
                <button
                  type="button"
                  disabled={loading || page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium disabled:opacity-40 cursor-pointer"
                >
                  Anterior
                </button>
                <button
                  type="button"
                  disabled={loading || page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium disabled:opacity-40 cursor-pointer"
                >
                  Próxima
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-xs font-medium text-white cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </div>
      </div>

      <ConfirmModal
        isOpen={Boolean(unblockTarget)}
        title="Desbloquear anunciante?"
        description={
          unblockTarget
            ? `Tem certeza que deseja remover "${unblockTarget.page_name}" da Blacklist? Os anúncios desta página voltarão a aparecer nas próximas buscas.`
            : ""
        }
        confirmLabel="Desbloquear"
        loading={unblocking}
        onCancel={() => setUnblockTarget(null)}
        onConfirm={handleConfirmUnblock}
      />
    </>,
    document.body
  );
};
