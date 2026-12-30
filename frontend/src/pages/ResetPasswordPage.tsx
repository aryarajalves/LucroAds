import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
} from "lucide-react";

import { apiRequest } from "../lib/api";
import { useToast } from "../components/ToastProvider";

interface ResetPasswordPageProps {
  onBackToLogin: () => void;
}

interface ValidatedInfo {
  user_name: string;
  user_email: string;
}

export const ResetPasswordPage: React.FC<ResetPasswordPageProps> = ({ onBackToLogin }) => {
  const { showToast } = useToast();
  const token = new URLSearchParams(window.location.search).get("token") || "";

  const [checking, setChecking] = useState(true);
  const [validInfo, setValidInfo] = useState<ValidatedInfo | null>(null);
  const [invalidReason, setInvalidReason] = useState<string | null>(null);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token || token.length < 16) {
      setInvalidReason("Link de redefinição inválido ou incompleto.");
      setChecking(false);
      return;
    }

    apiRequest<ValidatedInfo>(
      `/api/auth/reset-password/validate?token=${encodeURIComponent(token)}`
    )
      .then(setValidInfo)
      .catch((err) =>
        setInvalidReason(
          err instanceof Error
            ? err.message
            : "Link inválido ou expirado. Solicite um novo ao administrador."
        )
      )
      .finally(() => setChecking(false));
  }, [token]);

  const rules = [
    { ok: newPassword.length >= 12, label: "No mínimo 12 caracteres" },
    { ok: /[A-Z]/.test(newPassword), label: "Pelo menos 1 letra maiúscula" },
    { ok: /[a-z]/.test(newPassword), label: "Pelo menos 1 letra minúscula" },
    { ok: /\d/.test(newPassword), label: "Pelo menos 1 número" },
    { ok: /[^A-Za-z0-9]/.test(newPassword), label: "Pelo menos 1 caractere especial" },
  ];
  const allRulesOk = rules.every((r) => r.ok);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allRulesOk) {
      showToast("A nova senha ainda não atende a todos os requisitos de segurança.", "error");
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast("As senhas digitadas não coincidem.", "error");
      return;
    }

    setSaving(true);
    try {
      await apiRequest("/api/auth/reset-password/confirm", {
        method: "POST",
        body: JSON.stringify({ token, new_password: newPassword }),
      });
      setDone(true);
      showToast("Senha redefinida com sucesso!", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao redefinir senha.", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-2 bg-white">
      <div className="flex flex-col justify-center items-center px-6 sm:px-12 lg:px-16 py-10 bg-white">
        <div className="w-full max-w-md space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 tracking-tight">LucroAds</h1>
              <p className="text-xs text-slate-500">Redefinição de senha de acesso</p>
            </div>
          </div>

          {checking ? (
            <div className="py-12 flex items-center justify-center gap-2 text-slate-500 text-sm">
              <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
              Validando link de redefinição...
            </div>
          ) : done ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 space-y-4">
              <div className="flex items-center gap-2.5 text-emerald-700 font-semibold">
                <CheckCircle2 className="w-5 h-5" />
                <span>Senha alterada com sucesso!</span>
              </div>
              <p className="text-sm text-slate-600">
                Sua nova senha já está ativa. Agora você pode entrar normalmente no painel.
              </p>
              <button
                type="button"
                onClick={onBackToLogin}
                className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
              >
                Ir para o Login
              </button>
            </div>
          ) : invalidReason ? (
            <div className="rounded-2xl border border-red-200 bg-red-50/70 p-6 space-y-4">
              <div className="flex items-center gap-2.5 text-red-700 font-semibold">
                <AlertCircle className="w-5 h-5" />
                <span>Link indisponível</span>
              </div>
              <p className="text-sm text-red-700">{invalidReason}</p>
              <button
                type="button"
                onClick={onBackToLogin}
                className="w-full py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium"
              >
                Voltar para o Login
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-xs">
                <p className="text-slate-500">Definindo nova senha para:</p>
                <p className="font-semibold text-slate-900 text-sm mt-0.5">
                  {validInfo?.user_name}
                </p>
                <p className="text-slate-600">{validInfo?.user_email}</p>
              </div>

              <div>
                <label
                  htmlFor="reset-new-password"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Nova senha
                </label>
                <div className="relative">
                  <input
                    id="reset-new-password"
                    name="reset_new_password_field"
                    type={showPass ? "text" : "password"}
                    autoComplete="new-password"
                    readOnly={!unlocked}
                    onPointerDown={() => setUnlocked(true)}
                    onFocus={() => setUnlocked(true)}
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Crie uma senha forte (mín. 12 caracteres)"
                    className="w-full rounded-lg border border-slate-200 pl-3.5 pr-10 py-2.5 text-sm outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((prev) => !prev)}
                    aria-label={showPass ? "Ocultar senha" : "Mostrar senha"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="reset-confirm-password"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Confirmar nova senha
                </label>
                <input
                  id="reset-confirm-password"
                  name="reset_confirm_password_field"
                  type={showPass ? "text" : "password"}
                  autoComplete="new-password"
                  readOnly={!unlocked}
                  onPointerDown={() => setUnlocked(true)}
                  onFocus={() => setUnlocked(true)}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repita a nova senha"
                  className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500"
                />
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
                {rules.map((r) => (
                  <div
                    key={r.label}
                    className={`flex items-center gap-2 text-xs ${
                      r.ok ? "text-emerald-700 font-medium" : "text-slate-500"
                    }`}
                  >
                    <Check
                      className={`w-3.5 h-3.5 ${r.ok ? "text-emerald-600" : "text-slate-300"}`}
                    />
                    <span>{r.label}</span>
                  </div>
                ))}
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                Salvar nova senha
              </button>
            </form>
          )}
        </div>
      </div>

      <div className="hidden lg:flex relative h-screen overflow-hidden bg-slate-950 items-center justify-center">
        <img
          src="/login-hero-3d.jpg"
          alt="Ilustração 3D LucroAds — Análise de tráfego pago e conversão"
          className="h-full w-full object-cover object-center"
        />
      </div>
    </div>
  );
};
