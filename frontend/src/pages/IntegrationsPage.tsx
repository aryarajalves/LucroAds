import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Facebook,
  Loader2,
  PowerOff,
  RefreshCw,
  Settings2,
  Webhook,
  XCircle,
} from "lucide-react";

import { apiRequest, formatDateTimeBR } from "../lib/api";
import { IntegrationStatus } from "../types/api";
import { ConfirmModal } from "../components/ConfirmModal";
import { MetaConfigModal } from "../components/MetaConfigModal";
import { MetaSyncProgressModal } from "../components/MetaSyncProgressModal";
import { Modal } from "../components/Modal";
import { useToast } from "../components/ToastProvider";

export const IntegrationsPage: React.FC = () => {
  const { showToast } = useToast();
  const [items, setItems] = useState<IntegrationStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const [metaModalOpen, setMetaModalOpen] = useState(false);
  const [confirmDisconnectMeta, setConfirmDisconnectMeta] = useState(false);
  const [disconnectingMeta, setDisconnectingMeta] = useState(false);

  const [zapModalOpen, setZapModalOpen] = useState(false);
  const [zapSecret, setZapSecret] = useState("");
  const [zapSecretUnlocked, setZapSecretUnlocked] = useState(false);
  const [showZapSecret, setShowZapSecret] = useState(false);
  const [savingZap, setSavingZap] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    apiRequest<IntegrationStatus[]>("/api/integrations")
      .then(setItems)
      .catch((err) =>
        showToast(err instanceof Error ? err.message : "Erro ao carregar integrações.", "error")
      )
      .finally(() => setLoading(false));
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const meta = items.find((i) => i.platform === "meta");
  const zapjords = items.find((i) => i.platform === "zapjords");

  const handleConfirmDisconnectMeta = async () => {
    setDisconnectingMeta(true);
    try {
      await apiRequest("/api/integrations/meta/disconnect", { method: "POST" });
      showToast("Token da Meta Ads desativado no LucroAds!", "success");
      setConfirmDisconnectMeta(false);
      setMetaModalOpen(false);
      load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao desativar Meta Ads.", "error");
    } finally {
      setDisconnectingMeta(false);
    }
  };

  const handleSyncMeta = async () => {
    setSyncing(true);
    try {
      const res = await apiRequest<{
        summary: { synced_accounts: number; synced_campaigns: number; errors: string[] };
      }>("/api/integrations/meta/sync", {
        method: "POST",
        body: JSON.stringify({ days_back: 7 }),
      });
      if (res.summary.errors.length > 0 && res.summary.synced_accounts === 0) {
        showToast(res.summary.errors[0], "error");
      } else {
        showToast(
          `Sincronizado: ${res.summary.synced_accounts} conta(s), ${res.summary.synced_campaigns} campanha(s).`,
          "success"
        );
      }
      load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro na sincronização.", "error");
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveZapJords = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingZap(true);
    try {
      await apiRequest("/api/integrations/zapjords", {
        method: "PUT",
        body: JSON.stringify({ webhook_secret: zapSecret.trim() }),
      });
      showToast("Segredo do ZapJords salvo com sucesso!", "success");
      setZapModalOpen(false);
      setZapSecret("");
      setZapSecretUnlocked(false);
      load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao salvar ZapJords.", "error");
    } finally {
      setSavingZap(false);
    }
  };

  const copyText = async (value: string | null | undefined, label: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      showToast(`${label} copiada!`, "success");
    } catch {
      showToast("Não foi possível copiar.", "error");
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-400 gap-2">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span className="text-sm">Carregando integrações...</span>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 max-w-5xl">
      <div className="bg-white rounded-xl border border-slate-200/80 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between gap-4">
        <div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <Facebook className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">Meta Ads</h2>
                <p className="text-xs text-slate-500">Facebook e Instagram (Marketing API)</p>
              </div>
            </div>
            {meta?.is_connected ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" /> Conectado
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 text-xs font-medium">
                <XCircle className="w-3.5 h-3.5" /> Pendente
              </span>
            )}
          </div>

          <div className="mt-4 space-y-1.5 text-xs text-slate-600">
            <p>
              <strong>Credenciais no .env:</strong>{" "}
              {meta?.has_env_credentials ? "Detectadas" : "Não preenchidas"}
            </p>
            <p>
              <strong>Contas sincronizadas:</strong> {meta?.accounts_count ?? 0}
            </p>
            <p>
              <strong>Última sincronização:</strong> {formatDateTimeBR(meta?.last_sync_at ?? null)}
            </p>
            {meta?.last_error && (
              <p className="text-red-600 bg-red-50 border border-red-100 rounded-lg p-2 mt-2">
                {meta.last_error}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={handleSyncMeta}
            disabled={syncing}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-60"
          >
            {syncing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            Sincronizar
          </button>
          <button
            type="button"
            onClick={() => setMetaModalOpen(true)}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium"
          >
            <Settings2 className="w-4 h-4" /> Configurar
          </button>
          {meta?.is_connected && (
            <button
              type="button"
              onClick={() => setConfirmDisconnectMeta(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-sm font-medium"
            >
              <PowerOff className="w-4 h-4" /> Desativar
            </button>
          )}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200/80 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between gap-4">
        <div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <Webhook className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">ZapJords</h2>
                <p className="text-xs text-slate-500">Vendas encaminhadas (JSON bruto)</p>
              </div>
            </div>
            {zapjords?.is_connected ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" /> Ativo
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 text-xs font-medium">
                <XCircle className="w-3.5 h-3.5" /> Pendente
              </span>
            )}
          </div>

          <div className="mt-4 space-y-2 text-xs text-slate-600">
            <p>
              <strong>Segredo no .env:</strong>{" "}
              {zapjords?.has_env_credentials ? "Detectado" : "Não preenchido"}
            </p>
            <p>
              <strong>Último envio:</strong> {formatDateTimeBR(zapjords?.last_sync_at ?? null)}
            </p>
            {zapjords?.webhook_url && (
              <div className="mt-2">
                <span className="block font-medium text-slate-500 mb-1">
                  Endpoint (header <code>X-ZAPJORDS-SECRET</code>):
                </span>
                <div className="flex items-center gap-2">
                  <code className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[11px] truncate">
                    {zapjords.webhook_url}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText(zapjords.webhook_url, "URL do ZapJords")}
                    className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600"
                    title="Copiar URL do ZapJords"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setZapModalOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium"
          >
            <Settings2 className="w-4 h-4" /> Configurar Segredo
          </button>
        </div>
      </div>

      <MetaConfigModal
        isOpen={metaModalOpen}
        meta={meta}
        onClose={() => setMetaModalOpen(false)}
        onSaved={load}
      />

      <ConfirmModal
        isOpen={confirmDisconnectMeta}
        title="Desativar integração Meta Ads"
        description="Isso removerá o token salvo no LucroAds e interromperá novas sincronizações até você configurar novamente. Deseja continuar?"
        confirmLabel="Desativar"
        loading={disconnectingMeta}
        onConfirm={handleConfirmDisconnectMeta}
        onCancel={() => setConfirmDisconnectMeta(false)}
      />

      <MetaSyncProgressModal isOpen={syncing} />

      <Modal
        isOpen={zapModalOpen}
        title="Configurar Integração ZapJords"
        onClose={() => {
          setZapModalOpen(false);
          setZapSecret("");
          setZapSecretUnlocked(false);
          setShowZapSecret(false);
        }}
      >
        <form onSubmit={handleSaveZapJords} autoComplete="off" className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Segredo (X-ZAPJORDS-SECRET)
            </label>
            {zapjords?.masked_token && (
              <div className="mb-2 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-xs text-emerald-700">
                <span>
                  Segredo salvo: <strong className="font-mono">{zapjords.masked_token}</strong>
                </span>
                <span className="text-[11px] text-emerald-600">Ativo</span>
              </div>
            )}
            <div className="relative">
              <input
                type={showZapSecret ? "text" : "password"}
                name="zapjords_secret_field"
                autoComplete="new-password"
                readOnly={!zapSecretUnlocked}
                onPointerDown={() => setZapSecretUnlocked(true)}
                onFocus={() => setZapSecretUnlocked(true)}
                required
                value={zapSecret}
                onChange={(e) => setZapSecret(e.target.value)}
                placeholder={
                  zapjords?.masked_token
                    ? "Cole um novo segredo para substituir o atual"
                    : "Defina o segredo compartilhado com o ZapJords"
                }
                className="w-full rounded-lg border border-slate-200 pl-3 pr-10 py-2 text-sm outline-none focus:border-blue-500"
              />
              <button
                type="button"
                onClick={() => setShowZapSecret((prev) => !prev)}
                aria-label={showZapSecret ? "Ocultar segredo" : "Mostrar segredo"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
              >
                {showZapSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setZapModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingZap}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-60"
            >
              {savingZap && <Loader2 className="w-4 h-4 animate-spin" />}
              Salvar
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
