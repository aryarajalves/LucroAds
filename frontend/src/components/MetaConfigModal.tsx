import React, { useEffect, useState } from "react";
import { FlaskConical, Loader2, Plus, X } from "lucide-react";

import { apiRequest } from "../lib/api";
import { IntegrationStatus } from "../types/api";
import { Modal } from "./Modal";
import { useToast } from "./ToastProvider";

interface MetaConfigModalProps {
  isOpen: boolean;
  meta: IntegrationStatus | undefined;
  onClose: () => void;
  onSaved: () => void;
}

export const MetaConfigModal: React.FC<MetaConfigModalProps> = ({
  isOpen,
  meta,
  onClose,
  onSaved,
}) => {
  const { showToast } = useToast();
  const [metaToken, setMetaToken] = useState("");
  const [metaAccountBadges, setMetaAccountBadges] = useState<string[]>([]);
  const [metaAccountDraft, setMetaAccountDraft] = useState("");
  const [metaDiscoveredAccounts, setMetaDiscoveredAccounts] = useState<
    { id: string; name: string }[]
  >([]);
  const [metaTokenUnlocked, setMetaTokenUnlocked] = useState(false);
  const [savingMeta, setSavingMeta] = useState(false);
  const [testingMeta, setTestingMeta] = useState(false);
  const [metaTestInfo, setMetaTestInfo] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      const savedList = (meta?.ad_account_ids || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      setMetaAccountBadges(savedList);
      setMetaAccountDraft("");
      setMetaDiscoveredAccounts([]);
      setMetaTestInfo(null);
      setMetaToken("");
      setMetaTokenUnlocked(false);
    }
  }, [isOpen, meta?.ad_account_ids]);

  const addAccountBadge = (raw: string) => {
    const cleaned = raw.trim().replace(/,/g, "");
    if (!cleaned) return;
    const normalized = cleaned.startsWith("act_") ? cleaned : `act_${cleaned}`;
    setMetaAccountBadges((prev) => (prev.includes(normalized) ? prev : [...prev, normalized]));
    setMetaAccountDraft("");
  };

  const removeAccountBadge = (id: string) => {
    setMetaAccountBadges((prev) => prev.filter((item) => item !== id));
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalBadges = [...metaAccountBadges];
    if (metaAccountDraft.trim()) {
      const cleaned = metaAccountDraft.trim().replace(/,/g, "");
      const normalized = cleaned.startsWith("act_") ? cleaned : `act_${cleaned}`;
      if (!finalBadges.includes(normalized)) finalBadges.push(normalized);
    }

    setSavingMeta(true);
    try {
      await apiRequest("/api/integrations/meta", {
        method: "PUT",
        body: JSON.stringify({
          access_token: metaToken.trim() || null,
          ad_account_ids: finalBadges.join(","),
        }),
      });
      showToast("Configuração da Meta Ads salva com sucesso!", "success");
      onClose();
      onSaved();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao salvar Meta Ads.", "error");
    } finally {
      setSavingMeta(false);
    }
  };

  const handleTestMetaToken = async () => {
    setTestingMeta(true);
    setMetaTestInfo(null);
    try {
      const res = await apiRequest<{
        valid: boolean;
        user_name: string;
        accounts_found: number;
        accounts?: { id: string; name: string }[];
      }>("/api/integrations/meta/test", {
        method: "POST",
        body: JSON.stringify({ access_token: metaToken.trim() || null }),
      });
      const msg = `Token válido! Conectado como "${res.user_name}" · ${res.accounts_found} conta(s) de anúncio encontradas.`;
      setMetaTestInfo(msg);
      setMetaDiscoveredAccounts(res.accounts || []);
      showToast(msg, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Falha ao validar token da Meta.", "error");
    } finally {
      setTestingMeta(false);
    }
  };

  return (
    <Modal isOpen={isOpen} title="Configurar Meta Ads" onClose={onClose}>
      <form onSubmit={handleSaveMeta} autoComplete="off" className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            Access Token da Meta (System User Token)
          </label>
          {meta?.masked_token && (
            <div className="mb-2 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-xs text-emerald-700">
              <span>
                Token salvo: <strong className="font-mono">{meta.masked_token}</strong>
              </span>
              <span className="text-[11px] text-emerald-600">Ativo</span>
            </div>
          )}
          <input
            type="password"
            name="meta_system_token_field"
            autoComplete="new-password"
            readOnly={!metaTokenUnlocked}
            onFocus={() => setMetaTokenUnlocked(true)}
            value={metaToken}
            onChange={(e) => {
              setMetaToken(e.target.value);
              setMetaTestInfo(null);
            }}
            placeholder={
              meta?.masked_token
                ? "Deixe vazio para manter o token salvo ou cole um novo para substituir"
                : "Cole aqui o System User Token da Meta"
            }
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            IDs das Contas de Anúncio (opcional — digite e aperte Enter)
          </label>
          <div className="rounded-lg border border-slate-200 focus-within:border-blue-500 p-2 space-y-2 bg-white">
            {metaAccountBadges.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {metaAccountBadges.map((accId) => (
                  <span
                    key={accId}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-xs font-mono font-medium"
                  >
                    <span>{accId}</span>
                    <button
                      type="button"
                      onClick={() => removeAccountBadge(accId)}
                      aria-label={`Remover conta ${accId}`}
                      className="text-blue-500 hover:text-red-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="flex items-center gap-2">
              <input
                type="text"
                name="meta_ad_accounts_field"
                autoComplete="off"
                value={metaAccountDraft}
                onChange={(e) => setMetaAccountDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addAccountBadge(metaAccountDraft);
                  }
                }}
                placeholder="Digite o ID (ex: 123456789) e aperte Enter..."
                className="flex-1 text-sm outline-none px-1.5 py-1"
              />
              {metaAccountDraft.trim() && (
                <button
                  type="button"
                  onClick={() => addAccountBadge(metaAccountDraft)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-medium"
                >
                  <Plus className="w-3.5 h-3.5" /> Adicionar
                </button>
              )}
            </div>
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            Se deixar vazio, o LucroAds sincroniza automaticamente todas as contas liberadas no token.
          </p>
        </div>

        {metaTestInfo && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700 space-y-2">
            <div className="font-medium">{metaTestInfo}</div>
            {metaDiscoveredAccounts.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {metaDiscoveredAccounts.map((acc) => {
                  const alreadyAdded = metaAccountBadges.includes(acc.id);
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      disabled={alreadyAdded}
                      onClick={() => addAccountBadge(acc.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                        alreadyAdded
                          ? "bg-emerald-100 border-emerald-300 text-emerald-800 opacity-70"
                          : "bg-white border-emerald-300 text-emerald-700 hover:bg-emerald-100"
                      }`}
                    >
                      <Plus className="w-3 h-3" />
                      <span>{acc.name || acc.id}</span>
                      <span className="font-mono text-[10px] opacity-75">({acc.id})</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={handleTestMetaToken}
            disabled={testingMeta}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 text-sm font-medium disabled:opacity-60"
          >
            {testingMeta ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FlaskConical className="w-4 h-4" />
            )}
            Testar Token
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingMeta}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-60"
            >
              {savingMeta && <Loader2 className="w-4 h-4 animate-spin" />}
              Salvar
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
};
