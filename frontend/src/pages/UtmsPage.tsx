import React, { useState } from "react";
import { Check, Code2, Copy } from "lucide-react";

import { useToast } from "../components/ToastProvider";

const META_STANDARD_PARAMS =
  "utm_source=FB&utm_campaign={{campaign.name}}|{{campaign.id}}&utm_medium={{adset.name}}|{{adset.id}}&utm_content={{ad.name}}|{{ad.id}}&utm_term={{placement}}&sck=FB|{{campaign.id}}|{{adset.id}}|{{ad.id}}";

const REACT_QUIZ_SCRIPT = `const UTM_KEYS = [
  "utm_source",
  "utm_campaign",
  "utm_medium",
  "utm_content",
  "utm_term",
  "fbclid",
  "sck",
  "xcod",
];

// 1. Chame uma vez ao carregar o quiz (ex.: App.tsx ou main.tsx)
export function captureUtms() {
  const params = new URLSearchParams(window.location.search);
  const saved: Record<string, string> = {};

  UTM_KEYS.forEach((key) => {
    const val = params.get(key);
    if (val) saved[key] = val;
  });

  if (Object.keys(saved).length > 0) {
    localStorage.setItem("lucroads_utms", JSON.stringify(saved));
  }
}

// 2. Use no botão final do quiz que redireciona para o checkout Hotmart
export function buildHotmartCheckoutUrl(baseCheckoutUrl: string): string {
  const url = new URL(baseCheckoutUrl);
  const raw = localStorage.getItem("lucroads_utms");
  if (!raw) return url.toString();

  const saved: Record<string, string> = JSON.parse(raw);

  Object.entries(saved).forEach(([key, val]) => {
    if (val && !url.searchParams.has(key)) {
      url.searchParams.set(key, val);
    }
  });

  if (!url.searchParams.has("sck")) {
    const sck = [
      saved.utm_source || "FB",
      saved.utm_campaign || "",
      saved.utm_medium || "",
      saved.utm_content || "",
    ]
      .filter(Boolean)
      .join("|");
    if (sck) url.searchParams.set("sck", sck);
  }

  return url.toString();
}

// Exemplo no botão de compra:
// window.location.href = buildHotmartCheckoutUrl("https://pay.hotmart.com/SEU_CHECKOUT");`;

export const UtmsPage: React.FC = () => {
  const { showToast } = useToast();
  const [baseUrl, setBaseUrl] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyText = async (text: string, label: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      showToast(`${label} copiado para a área de transferência!`, "success");
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      showToast("Não foi possível copiar automaticamente.", "error");
    }
  };

  const trimmedUrl = baseUrl.trim();
  const previewUrl = trimmedUrl
    ? `${trimmedUrl}${trimmedUrl.includes("?") ? "&" : "?"}${META_STANDARD_PARAMS}`
    : "";

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="bg-white rounded-xl border border-slate-200/80 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <h2 className="text-base font-semibold text-slate-900">
          Código de UTM Padrão para Meta Ads (Facebook &amp; Instagram)
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Cole este código no campo <strong>Parâmetros de URL</strong> no nível do anúncio no
          Gerenciador de Anúncios da Meta. Ele envia automaticamente os IDs de campanha, conjunto e
          anúncio para o rastreamento da Hotmart.
        </p>

        <div className="mt-4 bg-slate-900 text-slate-100 rounded-lg p-4 font-mono text-xs break-all leading-relaxed">
          {META_STANDARD_PARAMS}
        </div>

        <div className="mt-4">
          <button
            type="button"
            onClick={() => copyText(META_STANDARD_PARAMS, "Código UTM da Meta", "meta")}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium"
          >
            {copiedKey === "meta" ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            {copiedKey === "meta" ? "Copiado!" : "Copiar parâmetros da Meta"}
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200/80 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex items-center gap-2">
          <Code2 className="w-4 h-4 text-blue-600" />
          <h2 className="text-base font-semibold text-slate-900">
            Script de Repasse de UTMs para Quiz / Página de Vendas (React)
          </h2>
        </div>
        <p className="mt-1 text-sm text-slate-500">
          Para funis com <strong>Quiz em várias etapas</strong> ou página própria em React: salve as
          UTMs na entrada (<code>captureUtms</code>) e anexe automaticamente no redirecionamento
          para o checkout da Hotmart (<code>buildHotmartCheckoutUrl</code>), preservando também o{" "}
          <code>sck</code> para Order Bump e Upsell.
        </p>

        <pre className="mt-4 bg-slate-900 text-slate-100 rounded-lg p-4 font-mono text-xs overflow-x-auto max-h-80 leading-relaxed">
          <code>{REACT_QUIZ_SCRIPT}</code>
        </pre>

        <div className="mt-4">
          <button
            type="button"
            onClick={() => copyText(REACT_QUIZ_SCRIPT, "Script React de UTMs", "react")}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium"
          >
            {copiedKey === "react" ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            {copiedKey === "react" ? "Copiado!" : "Copiar script React"}
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200/80 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <h3 className="text-sm font-semibold text-slate-900">
          Montar Link Completo com UTMs (Opcional)
        </h3>
        <form onSubmit={(e) => e.preventDefault()} autoComplete="off" className="mt-3 space-y-3">
          <input
            type="url"
            name="utm_destination_url"
            autoComplete="off"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="https://seusite.com.br/quiz"
            className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500"
          />

          {previewUrl && (
            <div className="space-y-2">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 font-mono text-xs text-slate-700 break-all">
                {previewUrl}
              </div>
              <button
                type="button"
                onClick={() => copyText(previewUrl, "Link completo", "link")}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700"
              >
                {copiedKey === "link" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === "link" ? "Copiado!" : "Copiar link completo"}
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
