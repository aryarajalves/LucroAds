import { UiAuditReport, UiAuditSectionResult } from "../types/api";

const FORBIDDEN_TERMS = [
  "excluir",
  "apagar",
  "deletar",
  "delete",
  "remover",
  "sair",
  "logout",
  "desconectar",
  "salvar",
  "enviar",
  "disparar",
  "publicar",
  "confirmar",
  "criar",
  "novo",
  "nova",
  "adicionar",
  "editar",
  "alterar",
  "atualizar",
  "sincronizar",
  "resetar",
  "redefinir",
  "limpar",
  "restaurar",
  "backup",
  "baixar",
  "download",
  "exportar",
  "importar",
  "executar auditoria",
  "tab-server-audit",
  "pagar",
  "comprar",
  "assinar",
  "bloquear",
  "banir",
  "revogar",
  "testar webhook",
  "copiar",
  "selecionar todos",
  "desmarcar todos",
  "configurar",
];

/**
 * Valida se um botão é 100% seguro para clique automático durante a auditoria de UI.
 */
export function isSafeButtonToClick(btn: HTMLButtonElement): boolean {
  if (btn.disabled) return false;
  if (btn.getAttribute("data-audit-ignore") === "true") return false;
  const type = (btn.getAttribute("type") || "").toLowerCase();
  if (type === "submit" || type === "reset") return false;

  const haystack = [
    btn.textContent || "",
    btn.getAttribute("aria-label") || "",
    btn.getAttribute("title") || "",
    btn.getAttribute("data-testid") || "",
  ]
    .join(" ")
    .toLowerCase();

  for (const term of FORBIDDEN_TERMS) {
    if (haystack.includes(term)) {
      return false;
    }
  }
  return true;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function waitForScreenReady(doc: Document, timeoutMs = 4000): Promise<void> {
  const start = performance.now();
  while (performance.now() - start < timeoutMs) {
    const text = (doc.querySelector("main")?.textContent || "").toLowerCase();
    const hasSpinner = Boolean(doc.querySelector("main .animate-spin"));
    if (!hasSpinner && !text.includes("carregando") && text.trim().length > 0) {
      await sleep(120);
      return;
    }
    await sleep(80);
  }
}

export async function runUiAuditInIframe(
  onSectionProgress?: (section: UiAuditSectionResult) => void
): Promise<UiAuditReport> {
  const totalStart = performance.now();
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.left = "-9999px";
  iframe.style.top = "0";
  iframe.style.width = "1280px";
  iframe.style.height = "860px";
  iframe.style.opacity = "0";
  iframe.style.pointerEvents = "none";
  iframe.setAttribute("aria-hidden", "true");
  iframe.src = `${window.location.origin}/?__ui_audit=1`;

  document.body.appendChild(iframe);

  const sections: UiAuditSectionResult[] = [];
  let totalButtonsTested = 0;

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error("Timeout ao carregar iframe da auditoria.")), 10000);
      iframe.onload = () => {
        window.clearTimeout(timer);
        resolve();
      };
      iframe.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error("Erro ao abrir iframe da auditoria."));
      };
    });

    const win = iframe.contentWindow as (Window & typeof globalThis) | null;
    const doc = iframe.contentDocument;
    if (!win || !doc) {
      throw new Error("Contexto do iframe indisponível.");
    }

    // Aguarda app autenticado montar a barra lateral
    const bootStart = performance.now();
    while (performance.now() - bootStart < 6000) {
      if (doc.querySelector("[data-audit-nav-item]")) break;
      await sleep(100);
    }

    // Intercepta fetch, console.error e erros de runtime dentro do iframe
    let activeErrors: string[] = [];
    const origFetch = win.fetch.bind(win);
    win.fetch = async (...args: Parameters<typeof fetch>) => {
      try {
        const res = await origFetch(...args);
        if (res.status >= 400) {
          const reqUrl = typeof args[0] === "string" ? args[0] : String(args[0]);
          activeErrors.push(`API HTTP ${res.status} em ${reqUrl}`);
        }
        return res;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          throw err;
        }
        activeErrors.push(`Erro de rede: ${err instanceof Error ? err.message : String(err)}`);
        throw err;
      }
    };

    const origConsoleError = win.console.error.bind(win.console);
    win.console.error = (...args: unknown[]) => {
      activeErrors.push(`console.error: ${args.map(String).join(" ").slice(0, 180)}`);
      origConsoleError(...args);
    };

    win.addEventListener("error", (ev) => {
      activeErrors.push(`JS Error: ${ev.message}`);
    });
    win.addEventListener("unhandledrejection", (ev) => {
      activeErrors.push(`Unhandled Promise: ${String(ev.reason).slice(0, 160)}`);
    });

    // Descobre dinamicamente os itens da barra lateral
    const navButtons = Array.from(
      doc.querySelectorAll<HTMLButtonElement>("[data-audit-nav-item]")
    );
    const navIds = navButtons.map((b) => ({
      id: b.getAttribute("data-audit-nav-item") || "unknown",
      label: (b.textContent || "").trim() || "Seção",
    }));

    for (const nav of navIds) {
      activeErrors = [];
      const secStart = performance.now();
      let testedCount = 0;

      const btn = doc.querySelector<HTMLButtonElement>(`[data-audit-nav-item="${nav.id}"]`);
      if (!btn) {
        const result: UiAuditSectionResult = {
          section_id: nav.id,
          label: nav.label,
          buttons_tested: 0,
          duration_ms: 0,
          status: "error",
          errors: ["Botão de navegação não encontrado na barra lateral."],
        };
        sections.push(result);
        onSectionProgress?.(result);
        continue;
      }

      btn.click();
      await waitForScreenReady(doc);

      const mainEl = doc.querySelector("main");
      if (!mainEl || (mainEl.textContent || "").trim().length === 0) {
        activeErrors.push("Área principal renderizou vazia (possível crash de tela).");
      } else {
        const innerButtons = Array.from(mainEl.querySelectorAll<HTMLButtonElement>("button"))
          .filter(isSafeButtonToClick)
          .slice(0, 15);

        for (const innerBtn of innerButtons) {
          if (!doc.body.contains(innerBtn)) continue;
          try {
            innerBtn.click();
            testedCount += 1;
            await sleep(90);
            doc.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
          } catch (err) {
            activeErrors.push(
              `Erro ao clicar em "${(innerBtn.textContent || "").trim()}": ${String(err)}`
            );
          }
        }
      }

      totalButtonsTested += testedCount;
      const result: UiAuditSectionResult = {
        section_id: nav.id,
        label: nav.label,
        buttons_tested: testedCount,
        duration_ms: Math.round(performance.now() - secStart),
        status: activeErrors.length > 0 ? "error" : "ok",
        errors: [...activeErrors],
      };
      sections.push(result);
      onSectionProgress?.(result);
    }
  } finally {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  }

  return {
    total_sections: sections.length,
    ok_sections: sections.filter((s) => s.status === "ok").length,
    total_buttons_tested: totalButtonsTested,
    duration_ms: Math.round(performance.now() - totalStart),
    sections,
  };
}
