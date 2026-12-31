import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, X } from "lucide-react";

interface SpyCollectionModalProps {
  isOpen: boolean;
  saving: boolean;
  onClose: () => void;
  onSubmit: (name: string, description: string) => void;
}

export const SpyCollectionModal: React.FC<SpyCollectionModalProps> = ({
  isOpen,
  saving,
  onClose,
  onSubmit,
}) => {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    setName("");
    setDescription("");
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
    onSubmit(name.trim(), description.trim());
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9000] flex items-center justify-center bg-slate-900/60 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="spy-collection-modal-title"
    >
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 max-w-md w-full p-6">
        <div className="flex items-center justify-between gap-3 mb-4">
          <h3 id="spy-collection-modal-title" className="text-base font-semibold text-slate-900">
            Nova pasta da coleção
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

        <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
          <div>
            <label htmlFor="spy-col-name" className="block text-xs font-medium text-slate-700 mb-1">
              Nome da pasta *
            </label>
            <input
              id="spy-col-name"
              name="spy_folder_label"
              type="text"
              required
              maxLength={80}
              autoFocus
              autoComplete="off"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Ganchos Astrowake, Quiz Validados..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label htmlFor="spy-col-desc" className="block text-xs font-medium text-slate-700 mb-1">
              Descrição (opcional)
            </label>
            <input
              id="spy-col-desc"
              name="spy_folder_desc"
              type="text"
              maxLength={255}
              autoComplete="off"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Referências de vídeos com retenção alta"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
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
              Criar pasta
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
