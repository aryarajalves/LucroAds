import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, X } from "lucide-react";

export interface SpyCompetitorFormPayload {
  name: string;
  search_query: string;
  page_url: string;
  country: string;
  notes: string;
}

interface SpyCompetitorModalProps {
  isOpen: boolean;
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: SpyCompetitorFormPayload) => void;
}

export const SpyCompetitorModal: React.FC<SpyCompetitorModalProps> = ({
  isOpen,
  saving,
  onClose,
  onSubmit,
}) => {
  const [name, setName] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [pageUrl, setPageUrl] = useState("");
  const [country, setCountry] = useState("BR");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    setName("");
    setSearchQuery("");
    setPageUrl("");
    setCountry("BR");
    setNotes("");
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, saving, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSubmit({
      name: name.trim(),
      search_query: (searchQuery || name).trim(),
      page_url: pageUrl.trim(),
      country,
      notes: notes.trim(),
    });
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9000] flex items-center justify-center bg-slate-900/60 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="spy-competitor-modal-title"
    >
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 max-w-md w-full p-6">
        <div className="flex items-center justify-between gap-3 mb-4">
          <h3 id="spy-competitor-modal-title" className="text-base font-semibold text-slate-900">
            Adicionar concorrente ao Radar
          </h3>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Fechar"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} autoComplete="off" className="space-y-3.5">
          <div>
            <label htmlFor="spy-comp-name" className="block text-xs font-medium text-slate-700 mb-1">
              Nome do Concorrente / Página *
            </label>
            <input
              id="spy-comp-name"
              name="spy_competitor_label"
              type="text"
              required
              autoFocus
              autoComplete="off"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Portal Astral Pro"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="spy-comp-query" className="block text-xs font-medium text-slate-700 mb-1">
                Termo na Biblioteca (opcional)
              </label>
              <input
                id="spy-comp-query"
                name="spy_competitor_query"
                type="text"
                autoComplete="off"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Se vazio, usa o nome"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label htmlFor="spy-comp-country" className="block text-xs font-medium text-slate-700 mb-1">
                País
              </label>
              <select
                id="spy-comp-country"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm text-slate-800 bg-white"
              >
                <option value="BR">BR</option>
                <option value="US">US</option>
                <option value="PT">PT</option>
                <option value="ES">ES</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="spy-comp-url" className="block text-xs font-medium text-slate-700 mb-1">
              URL da Página / Site (opcional)
            </label>
            <input
              id="spy-comp-url"
              name="spy_competitor_site"
              type="url"
              autoComplete="off"
              value={pageUrl}
              onChange={(e) => setPageUrl(e.target.value)}
              placeholder="https://instagram.com/..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label htmlFor="spy-comp-notes" className="block text-xs font-medium text-slate-700 mb-1">
              Anotações (opcional)
            </label>
            <input
              id="spy-comp-notes"
              name="spy_competitor_notes"
              type="text"
              autoComplete="off"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex.: Principal concorrente de quiz astrológico"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || !name.trim()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-sm font-medium text-white disabled:opacity-50 cursor-pointer"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Adicionar ao Radar
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
