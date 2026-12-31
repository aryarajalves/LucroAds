import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  ExternalLink,
  GitBranch,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
} from "lucide-react";

import { apiRequest, formatDateTimeBR } from "../lib/api";
import { ConfirmModal } from "./ConfirmModal";
import { SpyFunnelSnapshotData, SpySavedAdItem } from "./SpyAdCard";
import { SpyFunnelMindMap } from "./SpyFunnelMindMap";
import { useToast } from "./ToastProvider";

interface CustomFunnelStep {
  label: string;
  url: string;
  notes: string;
}

interface SpyFunnelModalProps {
  ad: SpySavedAdItem | null;
  onClose: () => void;
  onUpdated: () => void;
}

export const SpyFunnelModal: React.FC<SpyFunnelModalProps> = ({
  ad,
  onClose,
  onUpdated,
}) => {
  const { showToast } = useToast();
  const [snapshot, setSnapshot] = useState<SpyFunnelSnapshotData | null>(null);
  const [activeView, setActiveView] = useState<"map" | "snapshot">("map");
  const [capturing, setCapturing] = useState(false);
  const [confirmRecaptureOpen, setConfirmRecaptureOpen] = useState(false);
  const [savingSteps, setSavingSteps] = useState(false);
  const [steps, setSteps] = useState<CustomFunnelStep[]>([]);
  const [newLabel, setNewLabel] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [newNotes, setNewNotes] = useState("");

  useEffect(() => {
    if (!ad) {
      setSnapshot(null);
      setSteps([]);
      setConfirmRecaptureOpen(false);
      return;
    }
    setSnapshot(ad.funnel_snapshot || null);
    setActiveView("map");
    const savedSteps = ad.funnel_snapshot?.custom_steps || [];
    setSteps(
      savedSteps.map((s) => ({
        label: s.label || "",
        url: s.url || "",
        notes: s.notes || "",
      }))
    );
    setNewLabel("");
    setNewUrl("");
    setNewNotes("");
  }, [ad]);

  useEffect(() => {
    if (!ad) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !capturing && !savingSteps && !confirmRecaptureOpen) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ad, capturing, savingSteps, confirmRecaptureOpen, onClose]);

  if (!ad) return null;

  const handleCaptureNow = async () => {
    setCapturing(true);
    try {
      const res = await apiRequest<{ funnel_snapshot: SpyFunnelSnapshotData }>(
        `/api/spy/ads/${ad.id}/capture-funnel`,
        { method: "POST" }
      );
      setSnapshot(res.funnel_snapshot);
      setConfirmRecaptureOpen(false);
      showToast("Raio-X do funil capturado e salvo com sucesso!", "success");
      onUpdated();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao capturar funil.", "error");
    } finally {
      setCapturing(false);
    }
  };

  const handleAddStep = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLabel.trim()) return;
    setSteps((prev) => [
      ...prev,
      { label: newLabel.trim(), url: newUrl.trim(), notes: newNotes.trim() },
    ]);
    setNewLabel("");
    setNewUrl("");
    setNewNotes("");
  };

  const handleSaveSteps = async () => {
    setSavingSteps(true);
    try {
      const res = await apiRequest<{ funnel_snapshot: SpyFunnelSnapshotData }>(
        `/api/spy/ads/${ad.id}/funnel-steps`,
        {
          method: "PUT",
          body: JSON.stringify({
            steps: steps.map((s) => ({
              label: s.label,
              url: s.url || null,
              notes: s.notes || null,
            })),
          }),
        }
      );
      setSnapshot(res.funnel_snapshot);
      showToast("Etapas do funil salvas com sucesso!", "success");
      onUpdated();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao salvar etapas do funil.", "error");
    } finally {
      setSavingSteps(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9000] flex items-center justify-center bg-slate-900/60 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="spy-funnel-modal-title"
    >
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <GitBranch className="w-5 h-5 text-blue-600 shrink-0" />
            <div className="min-w-0">
              <h3 id="spy-funnel-modal-title" className="text-base font-semibold text-slate-900 truncate">
                Raio-X do Funil — {ad.page_name}
              </h3>
              {snapshot?.captured_at && (
                <p className="text-[11px] text-slate-500">
                  Última captura: {formatDateTimeBR(snapshot.captured_at)} (HTTP {snapshot.http_status ?? "—"})
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {ad.destination_url && (
              <button
                type="button"
                disabled={capturing}
                onClick={() => (snapshot ? setConfirmRecaptureOpen(true) : handleCaptureNow())}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-medium disabled:opacity-50 cursor-pointer"
              >
                {capturing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                {snapshot ? "Recapturar Funil" : "Capturar Funil"}
              </button>
            )}
            <button
              type="button"
              disabled={capturing || savingSteps}
              onClick={onClose}
              aria-label="Fechar"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="px-6 pt-3 border-b border-slate-100 flex items-center gap-2 bg-slate-50/40">
          <button
            type="button"
            onClick={() => setActiveView("map")}
            className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              activeView === "map"
                ? "border-indigo-600 text-indigo-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            Mapa Mental (Árvore de Decisão)
          </button>
          <button
            type="button"
            onClick={() => setActiveView("snapshot")}
            className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              activeView === "snapshot"
                ? "border-blue-600 text-blue-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            Captura da Página &amp; Etapas ({steps.length})
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {activeView === "map" ? (
            <SpyFunnelMindMap
              ad={ad}
              funnelMap={snapshot?.funnel_map || null}
              onSaved={(newSnap) => {
                setSnapshot(newSnap);
                onUpdated();
              }}
            />
          ) : (
            <>
          {snapshot ? (
            <>
              {/* URL Final + Tecnologias + Preços */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                {snapshot.final_url && (
                  <div className="text-xs">
                    <span className="font-semibold text-slate-600 block mb-0.5">URL Final do Funil:</span>
                    <a
                      href={snapshot.final_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 hover:underline break-all inline-flex items-center gap-1"
                    >
                      {snapshot.final_url}
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  </div>
                )}

                {snapshot.detected_tools && snapshot.detected_tools.length > 0 && (
                  <div>
                    <span className="text-[11px] font-semibold text-slate-500 uppercase block mb-1">
                      Tecnologias Detectadas
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {snapshot.detected_tools.map((t) => (
                        <span
                          key={t}
                          className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-100 text-[11px] font-medium"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {snapshot.detected_prices && snapshot.detected_prices.length > 0 && (
                  <div>
                    <span className="text-[11px] font-semibold text-slate-500 uppercase block mb-1">
                      Preços Encontrados na Página
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {snapshot.detected_prices.map((p) => (
                        <span
                          key={p}
                          className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold"
                        >
                          {p}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {snapshot.checkout_links && snapshot.checkout_links.length > 0 && (
                  <div>
                    <span className="text-[11px] font-semibold text-slate-500 uppercase block mb-1">
                      Links de Checkout / Oferta Detectados
                    </span>
                    <ul className="space-y-1 text-xs">
                      {snapshot.checkout_links.map((link) => (
                        <li key={link} className="truncate">
                          <a
                            href={link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 hover:underline"
                          >
                            {link}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Headlines e Cópia Salva do Texto */}
              {(snapshot.title || (snapshot.headings && snapshot.headings.length > 0) || snapshot.text_excerpt) && (
                <div className="rounded-xl border border-slate-200 p-4 space-y-2.5">
                  <span className="text-[11px] font-semibold text-slate-500 uppercase block">
                    Cópia Salva da Página (preservada mesmo se sair do ar)
                  </span>
                  {snapshot.title && (
                    <p className="text-sm font-semibold text-slate-900">{snapshot.title}</p>
                  )}
                  {snapshot.headings && snapshot.headings.length > 0 && (
                    <ul className="list-disc list-inside text-xs text-slate-700 space-y-0.5">
                      {snapshot.headings.map((h, i) => (
                        <li key={i}>{h}</li>
                      ))}
                    </ul>
                  )}
                  {snapshot.text_excerpt && (
                    <p className="text-xs text-slate-600 leading-relaxed max-h-40 overflow-y-auto bg-slate-50 rounded-lg p-3 border border-slate-100">
                      {snapshot.text_excerpt}
                    </p>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
              {ad.destination_url
                ? "Clique em 'Capturar Funil' acima para salvar o Raio-X automático da página de destino."
                : "Este anúncio não tem URL de destino salva, mas você pode mapear as etapas manualmente abaixo."}
            </div>
          )}

          {/* Mapa Editável de Etapas do Funil */}
          <div className="rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800">
                Mapa de Etapas do Funil ({steps.length})
              </span>
              <button
                type="button"
                disabled={savingSteps}
                onClick={handleSaveSteps}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-60 cursor-pointer"
              >
                {savingSteps ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Salvar Etapas
              </button>
            </div>

            {steps.length > 0 && (
              <div className="space-y-2">
                {steps.map((st, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 flex items-start justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-800">
                        {idx + 1}. {st.label}
                      </p>
                      {st.url && (
                        <a
                          href={st.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-600 hover:underline break-all block text-[11px]"
                        >
                          {st.url}
                        </a>
                      )}
                      {st.notes && <p className="text-[11px] text-slate-500 mt-0.5">{st.notes}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() => setSteps((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={`Remover etapa ${st.label}`}
                      className="p-1 text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleAddStep} autoComplete="off" className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
              <input
                type="text"
                name="funnel_step_label"
                autoComplete="off"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="Etapa (ex.: Checkout R$ 47)"
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-blue-500"
              />
              <input
                type="url"
                name="funnel_step_url"
                autoComplete="off"
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                placeholder="URL da etapa (opcional)"
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-blue-500"
              />
              <div className="flex gap-1.5">
                <input
                  type="text"
                  name="funnel_step_notes"
                  autoComplete="off"
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="Obs (ex.: 2 Order Bumps)"
                  className="flex-1 min-w-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-blue-500"
                />
                <button
                  type="submit"
                  disabled={!newLabel.trim()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-medium disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>
            </form>
          </div>
            </>
          )}
        </div>
      </div>

      <ConfirmModal
        isOpen={confirmRecaptureOpen}
        title="Recapturar dados do funil?"
        description="Isso vai acessar novamente a página de destino e atualizar os dados salvos (título, textos, preços, tecnologias e checkouts). Suas etapas manuais serão mantidas."
        confirmLabel="Recapturar Funil"
        variant="primary"
        loading={capturing}
        onCancel={() => setConfirmRecaptureOpen(false)}
        onConfirm={handleCaptureNow}
      />
    </div>,
    document.body
  );
};
