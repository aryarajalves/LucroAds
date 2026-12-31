import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bookmark, Check, Plus, Trash2, X } from "lucide-react";

import { MetaViewPreset } from "../hooks/useMetaViews";
import { ConfirmModal } from "./ConfirmModal";

interface MetaViewsMenuProps {
  views: MetaViewPreset[];
  activeViewId: string | null;
  onApplyView: (view: MetaViewPreset) => void;
  onSaveView: (name: string) => void;
  onDeleteView: (view: MetaViewPreset) => void;
}

export const MetaViewsMenu: React.FC<MetaViewsMenuProps> = ({
  views,
  activeViewId,
  onApplyView,
  onSaveView,
  onDeleteView,
}) => {
  const [open, setOpen] = useState(false);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [viewName, setViewName] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<MetaViewPreset | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const activeView = views.find((v) => v.id === activeViewId) || null;
  const builtInViews = views.filter((v) => v.isBuiltIn);
  const customViews = views.filter((v) => !v.isBuiltIn);

  useLayoutEffect(() => {
    if (!open || !wrapRef.current) return;
    const updatePosition = () => {
      if (!wrapRef.current) return;
      const rect = wrapRef.current.getBoundingClientRect();
      const menuWidth = 264;
      const viewportW = window.innerWidth || 1280;
      const left = Math.max(12, Math.min(rect.right - menuWidth, viewportW - menuWidth - 12));
      setMenuPos({ top: rect.bottom + 6, left });
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!wrapRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!saveModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSaveModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saveModalOpen]);

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = viewName.trim();
    if (!clean) return;
    onSaveView(clean);
    setViewName("");
    setSaveModalOpen(false);
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        title="Aplicar ou salvar visões personalizadas de filtros e colunas"
        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
          activeView
            ? "bg-indigo-50 border-indigo-200 text-indigo-700"
            : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
        }`}
      >
        <Bookmark className="w-3.5 h-3.5" />
        <span className="max-w-[120px] truncate">{activeView ? activeView.name : "Visões"}</span>
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            style={{ top: menuPos.top, left: menuPos.left }}
            className="fixed z-[9500] w-[264px] rounded-xl border border-slate-200 bg-white shadow-xl py-1.5"
          >
            <div className="px-3 py-1.5 border-b border-slate-100 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Visões rápidas
              </span>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setViewName("");
                  setSaveModalOpen(true);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Salvar atual
              </button>
            </div>

            <div className="max-h-64 overflow-y-auto py-1">
              {builtInViews.map((view) => {
                const isActive = activeViewId === view.id;
                return (
                  <button
                    key={view.id}
                    type="button"
                    onClick={() => {
                      onApplyView(view);
                      setOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isActive
                        ? "bg-indigo-50/70 text-indigo-700 font-semibold"
                        : "text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <span className="truncate">{view.name}</span>
                    {isActive && <Check className="w-3.5 h-3.5 shrink-0 text-indigo-600" />}
                  </button>
                );
              })}

              {customViews.length > 0 && (
                <>
                  <div className="mt-1 pt-1.5 px-3 pb-1 border-t border-slate-100 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Minhas visões
                  </div>
                  {customViews.map((view) => {
                    const isActive = activeViewId === view.id;
                    return (
                      <div
                        key={view.id}
                        className={`px-3 py-1.5 flex items-center justify-between gap-1.5 text-xs transition-colors ${
                          isActive ? "bg-indigo-50/70 text-indigo-700 font-semibold" : "text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onApplyView(view);
                            setOpen(false);
                          }}
                          className="flex-1 text-left truncate py-0.5 cursor-pointer flex items-center gap-1.5"
                        >
                          <span className="truncate">{view.name}</span>
                          {isActive && <Check className="w-3.5 h-3.5 shrink-0 text-indigo-600" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            setDeleteTarget(view);
                          }}
                          title={`Excluir visão "${view.name}"`}
                          aria-label={`Excluir visão ${view.name}`}
                          className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* Modal centralizado para salvar nova visão (não fecha ao clicar fora) */}
      {saveModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[9000] flex items-center justify-center bg-slate-900/60 backdrop-blur-[1px] p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="save-meta-view-title"
          >
            <div className="bg-white rounded-xl shadow-2xl border border-slate-200 max-w-md w-full p-6">
              <div className="flex items-center justify-between gap-3 mb-3">
                <h3 id="save-meta-view-title" className="text-base font-semibold text-slate-900">
                  Salvar visão personalizada
                </h3>
                <button
                  type="button"
                  onClick={() => setSaveModalOpen(false)}
                  aria-label="Fechar"
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-500 mb-4 leading-relaxed">
                Salva os filtros atuais (Status, Objetivo, Só com vendas, Mostrar ocultas) junto com as colunas visíveis e a ordem delas.
              </p>
              <form onSubmit={handleSaveSubmit} autoComplete="off" className="space-y-4">
                <div>
                  <label htmlFor="meta-view-name-input" className="block text-xs font-medium text-slate-700 mb-1">
                    Nome da visão
                  </label>
                  <input
                    id="meta-view-name-input"
                    name="meta_view_custom_label"
                    type="text"
                    maxLength={50}
                    autoFocus
                    autoComplete="off"
                    value={viewName}
                    onChange={(e) => setViewName(e.target.value)}
                    placeholder="Ex.: Escala Manhã, Criativos em Teste..."
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
                  />
                </div>
                <div className="flex items-center justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setSaveModalOpen(false)}
                    className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={!viewName.trim()}
                    className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-sm font-medium text-white disabled:opacity-50 cursor-pointer"
                  >
                    Salvar visão
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Excluir visão salva?"
        description={
          deleteTarget
            ? `Tem certeza que deseja excluir a visão "${deleteTarget.name}"? Esta ação não afeta suas campanhas na Meta Ads.`
            : ""
        }
        confirmLabel="Excluir visão"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) onDeleteView(deleteTarget);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};
