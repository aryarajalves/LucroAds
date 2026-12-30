import React, { useState } from "react";
import { Check, Clock, Copy, KeyRound, MessageCircle } from "lucide-react";

import { formatDateTimeBR } from "../lib/api";
import { Modal } from "./Modal";
import { useToast } from "./ToastProvider";

export interface ResetLinkData {
  token: string;
  reset_path: string;
  expires_at: string;
  user_name: string;
  user_email: string;
  whatsapp: string | null;
}

interface ResetPasswordLinkModalProps {
  data: ResetLinkData | null;
  onClose: () => void;
}

export const ResetPasswordLinkModal: React.FC<ResetPasswordLinkModalProps> = ({
  data,
  onClose,
}) => {
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);

  if (!data) return null;

  const fullUrl = `${window.location.origin}${data.reset_path}`;
  const digits = (data.whatsapp || "").replace(/\D/g, "");
  const whatsappText = encodeURIComponent(
    `Olá ${data.user_name}! Segue o link para redefinir sua senha de acesso no LucroAds (válido por 24h, uso único):\n${fullUrl}`
  );
  const whatsappUrl = digits.length >= 10 ? `https://wa.me/${digits}?text=${whatsappText}` : null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopied(true);
      showToast("Link de redefinição copiado!", "success");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast("Não foi possível copiar o link automaticamente.", "error");
    }
  };

  return (
    <Modal isOpen={true} title="Link de Redefinição de Senha" onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl bg-blue-50/70 border border-blue-200/80 p-3.5">
          <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
            <KeyRound className="w-4 h-4" />
          </div>
          <div className="min-w-0 text-xs">
            <p className="font-semibold text-slate-900 text-sm">{data.user_name}</p>
            <p className="text-slate-600 truncate">{data.user_email}</p>
            <p className="text-blue-700 mt-1 inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              Válido até {formatDateTimeBR(data.expires_at)} (uso único)
            </p>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1.5">
            Envie este link para o usuário criar a nova senha:
          </label>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-xs text-slate-700 break-all select-all">
            {fullUrl}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copied ? "Copiado!" : "Copiar Link"}
            </button>

            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                Enviar no WhatsApp
              </a>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 hover:bg-slate-50"
          >
            Fechar
          </button>
        </div>
      </div>
    </Modal>
  );
};
