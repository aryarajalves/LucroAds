import React, { useEffect, useState } from "react";
import { CheckCircle2, Circle, Eye, EyeOff, Loader2, ShieldCheck } from "lucide-react";

import { apiRequest } from "../lib/api";
import { User } from "../types/api";
import { Modal } from "./Modal";
import { SearchableSelect } from "./SearchableSelect";
import { useToast } from "./ToastProvider";

interface UserFormModalProps {
  isOpen: boolean;
  editingUser: User | null;
  onClose: () => void;
  onSaved: () => void;
}

const DDI_OPTIONS = [
  { value: "+55", label: "BR +55" },
  { value: "+1", label: "US +1" },
  { value: "+351", label: "PT +351" },
  { value: "+34", label: "ES +34" },
];

const ROLE_OPTIONS = [
  { value: "user", label: "Usuário" },
  { value: "admin", label: "Admin" },
];

const PERMISSION_ITEMS = [
  { key: "resumo", label: "Resumo" },
  { key: "meta", label: "Meta Ads" },
  { key: "configuracoes", label: "Configurações" },
];

function splitWhatsapp(raw: string | null | undefined): { ddi: string; number: string } {
  if (!raw) return { ddi: "+55", number: "" };
  const trimmed = raw.trim();
  const match = DDI_OPTIONS.find((d) => trimmed.startsWith(d.value));
  if (match) {
    return { ddi: match.value, number: trimmed.slice(match.value.length).trim() };
  }
  return { ddi: "+55", number: trimmed };
}

export const UserFormModal: React.FC<UserFormModalProps> = ({
  isOpen,
  editingUser,
  onClose,
  onSaved,
}) => {
  const { showToast } = useToast();
  const isEditing = Boolean(editingUser);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [ddi, setDdi] = useState("+55");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [passwordUnlocked, setPasswordUnlocked] = useState(false);
  const [role, setRole] = useState("user");
  const [isActive, setIsActive] = useState(true);
  const [permissions, setPermissions] = useState<Record<string, boolean>>({
    resumo: true,
    meta: true,
    pedidos: false,
    configuracoes: false,
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setPassword("");
    setShowPassword(false);
    setPasswordUnlocked(false);

    if (editingUser) {
      setName(editingUser.name);
      setEmail(editingUser.email);
      const parsed = splitWhatsapp(editingUser.whatsapp);
      setDdi(parsed.ddi);
      setPhone(parsed.number);
      setRole(editingUser.role === "admin" ? "admin" : "user");
      setIsActive(editingUser.is_active);
      setPermissions({
        resumo: Boolean(editingUser.permissions?.resumo ?? true),
        meta: Boolean(editingUser.permissions?.meta ?? true),
        pedidos: Boolean(editingUser.permissions?.pedidos ?? false),
        configuracoes: Boolean(editingUser.permissions?.configuracoes ?? false),
      });
    } else {
      setName("");
      setEmail("");
      setDdi("+55");
      setPhone("");
      setRole("user");
      setIsActive(true);
      setPermissions({
        resumo: true,
        meta: true,
        pedidos: false,
        configuracoes: false,
      });
    }
  }, [isOpen, editingUser]);

  const checks = {
    minLen: password.length >= 12,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    number: /\d/.test(password),
    special: /[^A-Za-z0-9]/.test(password),
  };
  const allPasswordChecksOk =
    checks.minLen && checks.upper && checks.lower && checks.number && checks.special;

  const handleRoleChange = (nextRole: string) => {
    setRole(nextRole);
    if (nextRole === "admin") {
      setPermissions({ resumo: true, meta: true, pedidos: true, configuracoes: true });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!isEditing || password.length > 0) && !allPasswordChecksOk) {
      showToast("A senha não atende a todos os requisitos de segurança.", "error");
      return;
    }

    const fullWhatsapp = phone.trim() ? `${ddi} ${phone.trim()}` : null;
    setSaving(true);
    try {
      if (isEditing && editingUser) {
        const body: Record<string, unknown> = {
          name: name.trim(),
          email: email.trim(),
          whatsapp: fullWhatsapp,
          role,
          permissions,
          is_active: isActive,
        };
        if (password.trim()) {
          body.password = password;
        }
        await apiRequest(`/api/users/${editingUser.id}`, {
          method: "PUT",
          body: JSON.stringify(body),
        });
        showToast("Usuário atualizado com sucesso!", "success");
      } else {
        await apiRequest("/api/users", {
          method: "POST",
          body: JSON.stringify({
            name: name.trim(),
            email: email.trim(),
            whatsapp: fullWhatsapp,
            password,
            role,
            permissions,
          }),
        });
        showToast("Usuário criado com sucesso!", "success");
      }
      onSaved();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao salvar usuário.", "error");
    } finally {
      setSaving(false);
    }
  };

  const renderReq = (ok: boolean, label: string) => (
    <li className={`flex items-center gap-2 text-xs ${ok ? "text-emerald-600 font-medium" : "text-slate-500"}`}>
      {ok ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <Circle className="w-3.5 h-3.5 shrink-0 text-slate-300" />}
      <span>{label}</span>
    </li>
  );

  return (
    <Modal
      isOpen={isOpen}
      title={isEditing ? "Editar Usuário" : "Criar Novo Usuário"}
      onClose={onClose}
      maxWidthClass="max-w-lg"
    >
      <form
        onSubmit={handleSubmit}
        autoComplete="off"
        className="space-y-4 max-h-[75vh] overflow-y-auto pr-1"
      >
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Nome Completo *</label>
          <input
            type="text"
            name="user_full_name"
            autoComplete="off"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex: Maria Silva"
            className="w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-blue-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">E-mail de Acesso *</label>
          <input
            type="email"
            name="user_access_email"
            autoComplete="off"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="usuario@email.com"
            className="w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-blue-500"
          />
          <p className="mt-1 text-[11px] text-slate-400">
            * O sistema verifica automaticamente se já existe conta com este e-mail.
          </p>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">WhatsApp / Telefone</label>
          <div className="flex gap-2">
            <SearchableSelect
              value={ddi}
              options={DDI_OPTIONS}
              onChange={setDdi}
              className="w-28 shrink-0"
            />
            <input
              type="text"
              name="user_whatsapp_phone"
              autoComplete="off"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="(00) 00000-0000"
              className="flex-1 rounded-lg border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-blue-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            Senha de Acesso {isEditing ? "(opcional para alterar)" : "*"}
          </label>
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              name="user_new_secret_pass"
              autoComplete="new-password"
              readOnly={!passwordUnlocked}
              onFocus={() => setPasswordUnlocked(true)}
              required={!isEditing}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mínimo 12 caracteres seguros"
              className="w-full rounded-lg border border-slate-200 pl-3.5 pr-10 py-2 text-sm outline-none focus:border-blue-500"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {(!isEditing || password.length > 0) && (
            <div className="mt-2.5 rounded-lg border border-blue-100 bg-blue-50/40 p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-700 mb-2">
                <ShieldCheck className="w-4 h-4" />
                <span>Requisitos da senha:</span>
              </div>
              <ul className="space-y-1">
                {renderReq(checks.minLen, "No mínimo 12 caracteres")}
                {renderReq(checks.upper, "Pelo menos 1 letra maiúscula")}
                {renderReq(checks.lower, "Pelo menos 1 letra minúscula")}
                {renderReq(checks.number, "Pelo menos 1 número")}
                {renderReq(checks.special, "Pelo menos 1 caractere especial (!@#$...)")}
              </ul>
            </div>
          )}
        </div>

        <SearchableSelect
          label="Tipo de Usuário *"
          value={role}
          options={ROLE_OPTIONS}
          onChange={handleRoleChange}
        />

        <div>
          <span className="block text-xs font-medium text-slate-500 mb-2">
            Telas permitidas para este usuário
          </span>
          <div className="grid grid-cols-2 gap-2">
            {PERMISSION_ITEMS.map((item) => (
              <label
                key={item.key}
                className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={Boolean(permissions[item.key])}
                  onChange={(e) =>
                    setPermissions((prev) => ({ ...prev, [item.key]: e.target.checked }))
                  }
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>
        </div>

        {isEditing && (
          <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="rounded border-slate-300 text-blue-600"
            />
            <span>Usuário ativo (pode acessar o sistema)</span>
          </label>
        )}

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 hover:bg-slate-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-60"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {isEditing ? "Salvar Alterações" : "Criar Usuário"}
          </button>
        </div>
      </form>
    </Modal>
  );
};
