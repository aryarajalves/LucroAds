import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, KeyRound, Loader2, ShieldAlert, X } from "lucide-react";

import { apiRequest } from "../lib/api";
import { SearchableSelect } from "./SearchableSelect";
import { useToast } from "./ToastProvider";

export interface McpScopeDef {
  key: string;
  label: string;
  description: string;
}

interface McpCreateTokenModalProps {
  isOpen: boolean;
  scopes: McpScopeDef[];
  onClose: () => void;
  onCreated: () => void;
}

const EXPIRY_OPTIONS = [
  { value: "", label: "Sem expiração" },
  { value: "30", label: "30 dias" },
  { value: "90", label: "90 dias" },
  { value: "365", label: "1 ano (365 dias)" },
];

export const McpCreateTokenModal: React.FC<McpCreateTokenModalProps> = ({
  isOpen,
  scopes,
  onClose,
  onCreated,
}) => {
  const { showToast } = useToast();
  const [name, setName] = useState("");
  const [selectedScopes, setSelectedScopes] = useState<string[]>([
    "read_summary",
    "read_meta",
    "read_organic",
  ]);
  const [expiresInDays, setExpiresInDays] = useState("");
  const [saving, setSaving] = useState(false);
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) {
        handleClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, saving]);

  const handleClose = () => {
    setName("");
    setSelectedScopes(["read_summary", "read_meta", "read_organic"]);
    setExpiresInDays("");
    setCreatedToken(null);
    setCopied(false);
    onClose();
  };

  const toggleScope = (key: string) => {
    setSelectedScopes((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast("Informe um nome para identificar o token MCP.", "error");
      return;
    }
    if (selectedScopes.length === 0) {
      showToast("Selecione ao menos uma permissão.", "error");
      return;
    }
    setSaving(true);
    try {
      const res = await apiRequest<{ plain_token: string }>("/api/mcp/tokens", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          scopes: selectedScopes,
          expires_in_days: expiresInDays ? Number(expiresInDays) : null,
        }),
      });
      setCreatedToken(res.plain_token);
      showToast("Token MCP gerado com sucesso!", "success");
      onCreated();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao gerar token MCP.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleCopyToken = async () => {
    if (!createdToken) return;
    try {
      await navigator.clipboard.writeText(createdToken);
      setCopied(true);
      showToast("Token MCP copiado para a área de transferência.", "success");
    } catch {
      showToast("Não foi possível copiar automaticamente. Selecione e copie o texto.", "error");
    }
  };

  if (!isOpen) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Novo Token MCP"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-[1px] p-4"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-blue-600" />
            <h3 className="text-base font-semibold text-slate-900">
              {createdToken ? "Token MCP Gerado" : "Criar Token de Acesso MCP"}
            </h3>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={handleClose}
            aria-label="Fechar"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {createdToken ? (
          <div className="p-5 space-y-4">
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-800 flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                <strong>Copie este token agora.</strong> Por segurança, ele é exibido uma única vez
                e apenas o hash fica salvo no servidor.
              </span>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center justify-between gap-2">
              <code className="text-xs font-mono text-slate-800 break-all select-all">
                {createdToken}
              </code>
              <button
                type="button"
                onClick={handleCopyToken}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium shrink-0 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? "Copiado" : "Copiar"}
              </button>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium cursor-pointer"
              >
                Concluir
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} autoComplete="off" className="p-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Nome do Token
              </label>
              <input
                type="text"
                name="mcp_token_label"
                autoComplete="off"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Agente Gestor de Tráfego"
                maxLength={120}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <SearchableSelect
                label="Validade do Token"
                value={expiresInDays}
                options={EXPIRY_OPTIONS}
                onChange={setExpiresInDays}
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-600 mb-2">
                Permissões concedidas a este token
              </span>
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {scopes.map((sc) => {
                  const checked = selectedScopes.includes(sc.key);
                  const isWrite = sc.key.startsWith("write_");
                  return (
                    <label
                      key={sc.key}
                      className={`flex items-start gap-2.5 p-2.5 rounded-xl border transition-colors cursor-pointer ${
                        checked
                          ? isWrite
                            ? "border-amber-300 bg-amber-50/50"
                            : "border-blue-300 bg-blue-50/40"
                          : "border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleScope(sc.key)}
                        className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-800">{sc.label}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{sc.description}</div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={saving}
                onClick={handleClose}
                className="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-sm font-medium cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-60 cursor-pointer"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Gerar Token
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
};
