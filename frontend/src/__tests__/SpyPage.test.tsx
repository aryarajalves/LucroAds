import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SpyPage } from "../pages/SpyPage";
import { ToastProvider } from "../components/ToastProvider";

const mockApiRequest = vi.fn();

vi.mock("../lib/api", async () => {
  const actual = await vi.importActual<typeof import("../lib/api")>("../lib/api");
  return {
    ...actual,
    apiRequest: (...args: unknown[]) => mockApiRequest(...args),
    getStoredToken: () => "fake-jwt",
  };
});

describe("SpyPage — Etapa 1 (Coleção, Termômetro de Escala, Funil e Exclusão Segura)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApiRequest.mockImplementation((path: string, opts?: RequestInit) => {
      if (path.startsWith("/api/spy/collections") && (!opts || opts.method === "GET")) {
        return Promise.resolve({
          items: [{ id: 1, name: "Ganchos Astrowake", description: null, color: "blue", ads_count: 1, created_at: null }],
          total: 1,
          page: 1,
          limit: 100,
          total_pages: 1,
        });
      }
      if (path.startsWith("/api/spy/ads") && (!opts || opts.method === "GET")) {
        return Promise.resolve({
          items: [
            {
              id: 10,
              collection_id: 1,
              collection_name: "Ganchos Astrowake",
              external_ad_id: "123456789",
              source_provider: "manual",
              page_name: "Portal Astral Pro",
              page_url: null,
              ad_library_url: "https://www.facebook.com/ads/library/?id=123456789",
              media_type: "video",
              original_media_url: null,
              storage_backend: "b2",
              has_stored_media: false,
              stored_media_endpoint: null,
              thumbnail_url: null,
              ad_copy: "Responda o quiz e descubra seu mapa.",
              headline: "Mapa Astral Revelado",
              cta_text: null,
              destination_url: "https://quiz.portalastral.com",
              funnel_type: "quiz",
              started_at: "2026-12-10",
              active_days: 21,
              variations_count: 4,
              scale_status: "scaling",
              notes: "Gancho forte nos 3s",
              tags: ["gancho", "quiz"],
              created_at: "2026-12-31T12:00:00-03:00",
            },
          ],
          total: 1,
          page: 1,
          limit: 12,
          total_pages: 1,
          summary: {
            total_saved: 1,
            scaling_count: 1,
            b2_configured: true,
          },
        });
      }
      return Promise.resolve({ ok: true });
    });
  });

  it("exibe coleção com badges Escalando, Quiz, Backblaze B2 e abre modais de criação e confirmação de exclusão", async () => {
    render(
      <ToastProvider>
        <SpyPage />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getAllByText("Portal Astral Pro").length).toBeGreaterThanOrEqual(1);
    });

    expect(screen.getByText("Escalando")).toBeInTheDocument();
    expect(screen.getAllByText("Quiz").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Backblaze B2 ativo")).toBeInTheDocument();
    expect(screen.getByText("Backblaze B2")).toBeInTheDocument();

    // Abre modal de salvar novo anúncio
    fireEvent.click(screen.getByRole("button", { name: /Salvar Anúncio/i }));
    expect(screen.getByText("Salvar anúncio na coleção")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    // Abre pop-up obrigatório de confirmação ao clicar em excluir anúncio
    fireEvent.click(screen.getByLabelText("Excluir anúncio Portal Astral Pro"));
    expect(screen.getByText("Excluir anúncio da coleção?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Excluir anúncio" }));

    await waitFor(() => {
      expect(mockApiRequest).toHaveBeenCalledWith("/api/spy/ads/10", { method: "DELETE" });
    });
  });

  it("permite alternar para aba Explorar, buscar anúncios multi-provedor e abrir modal de Provedores", async () => {
    mockApiRequest.mockImplementation((path: string, opts?: RequestInit) => {
      if (path.startsWith("/api/spy/collections")) {
        return Promise.resolve({ items: [], total: 0, page: 1, limit: 100, total_pages: 1 });
      }
      if (path.startsWith("/api/spy/ads") && (!opts || opts.method === "GET")) {
        return Promise.resolve({
          items: [],
          total: 0,
          page: 1,
          limit: 12,
          total_pages: 1,
          summary: { total_saved: 0, scaling_count: 0, b2_configured: false },
        });
      }
      if (path === "/api/spy/search") {
        return Promise.resolve({
          items: [
            {
              external_ad_id: "777888",
              source_provider: "apify",
              page_name: "Concorrente Escala",
              page_url: null,
              ad_library_url: "https://www.facebook.com/ads/library/?id=777888",
              media_type: "video",
              original_media_url: null,
              thumbnail_url: null,
              ad_copy: "Descubra seu mapa astral",
              headline: "Quiz Astrológico",
              cta_text: "Saiba mais",
              destination_url: "https://quiz.exemplo.com",
              funnel_type: "quiz",
              started_at: "2026-12-01",
              active_days: 30,
              variations_count: 6,
              scale_status: "scaling",
            },
          ],
          total: 1,
          provider_used: "apify",
          fallback_notice: null,
          blocked_reason: null,
          meta_library_url: "https://www.facebook.com/ads/library/?q=mapa",
        });
      }
      if (path === "/api/spy/settings") {
        return Promise.resolve({
          settings: {
            preferred_provider: "direct",
            apify_actor_id: "curious_coder~facebook-ads-library-scraper",
            has_apify_token: false,
            masked_apify_token: null,
            has_searchapi_key: false,
            masked_searchapi_key: null,
          },
        });
      }
      return Promise.resolve({ item: { id: 99, page_name: "Concorrente Escala" } });
    });

    render(
      <ToastProvider>
        <SpyPage userRole="super_admin" />
      </ToastProvider>
    );

    // Abre modal de Provedores (visível para admin/super_admin)
    fireEvent.click(screen.getByRole("button", { name: /Provedores/i }));
    await waitFor(() => {
      expect(screen.getByText("Provedores de Busca (Meta Ad Library)")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    // Muda para aba Explorar e executa busca
    fireEvent.click(screen.getByRole("button", { name: /Explorar/i }));
    const input = screen.getByPlaceholderText(/Digite o tema ou concorrente/i);
    fireEvent.change(input, { target: { value: "mapa astral" } });
    fireEvent.click(screen.getByRole("button", { name: /^Buscar Anúncios$/i }));

    await waitFor(() => {
      expect(screen.getAllByText("Concorrente Escala").length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.getByText("Escalando")).toBeInTheDocument();

    // Troca para Minha Coleção e volta para Explorar: resultado deve continuar preservado!
    fireEvent.click(screen.getByRole("button", { name: /Minha Coleção/i }));
    fireEvent.click(screen.getByRole("button", { name: /Explorar/i }));
    expect(screen.getAllByText("Concorrente Escala").length).toBeGreaterThanOrEqual(1);
  });

  it("abre modal de Interpretação IA ao clicar em Interpretar IA no card salvo", async () => {
    mockApiRequest.mockImplementation((path: string, opts?: RequestInit) => {
      if (path.startsWith("/api/spy/collections")) {
        return Promise.resolve({ items: [], total: 0, page: 1, limit: 100, total_pages: 1 });
      }
      if (path === "/api/spy/ads/10/analyze" && opts?.method === "POST") {
        return Promise.resolve({
          from_cache: false,
          analysis: {
            hook: "Gancho forte sobre padrões repetitivos.",
            pain_or_desire: "Clareza emocional.",
            mechanism: "Quiz astrológico em 2 minutos.",
            offer_and_cta: "CTA direto para o quiz.",
            strengths: ["Retenção nos 3s"],
            adaptation_ideas: ["Ideia 1 para Astrowake"],
            provider: "gemini",
            model: "gemini-2.0-flash",
          },
        });
      }
      if (path.startsWith("/api/spy/ads")) {
        return Promise.resolve({
          items: [
            {
              id: 10,
              collection_id: null,
              collection_name: null,
              external_ad_id: "123",
              source_provider: "manual",
              page_name: "Portal Astral Pro",
              page_url: null,
              ad_library_url: null,
              media_type: "video",
              original_media_url: null,
              storage_backend: "none",
              has_stored_media: false,
              stored_media_endpoint: null,
              thumbnail_url: null,
              ad_copy: "Copy de teste",
              headline: "Título",
              cta_text: null,
              destination_url: null,
              funnel_type: "quiz",
              started_at: null,
              active_days: 15,
              variations_count: 5,
              scale_status: "scaling",
              notes: null,
              tags: [],
              has_ai_analysis: false,
              ai_analysis: null,
              created_at: null,
            },
          ],
          total: 1,
          page: 1,
          limit: 12,
          total_pages: 1,
          summary: { total_saved: 1, scaling_count: 1, b2_configured: false },
        });
      }
      return Promise.resolve({});
    });

    render(
      <ToastProvider>
        <SpyPage userRole="super_admin" />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Interpretar IA/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Interpretar IA/i }));

    await waitFor(() => {
      expect(screen.getByText("Gancho forte sobre padrões repetitivos.")).toBeInTheDocument();
    });
    expect(screen.getByText("Ideia 1 para Astrowake")).toBeInTheDocument();
  });

  it("exibe aba Radar de Concorrentes, permite cadastrar, verificar e confirmar exclusão", async () => {
    mockApiRequest.mockImplementation((path: string, opts?: RequestInit) => {
      if (path.startsWith("/api/spy/collections")) {
        return Promise.resolve({ items: [], total: 0, page: 1, limit: 100, total_pages: 1 });
      }
      if (path.startsWith("/api/spy/ads")) {
        return Promise.resolve({
          items: [],
          total: 0,
          page: 1,
          limit: 12,
          total_pages: 1,
          summary: { total_saved: 0, scaling_count: 0, b2_configured: false },
        });
      }
      if (path.startsWith("/api/spy/competitors") && (!opts || opts.method === "GET")) {
        return Promise.resolve({
          items: [
            {
              id: 5,
              name: "Concorrente Astral",
              search_query: "concorrente astral",
              page_id: null,
              page_url: null,
              country: "BR",
              notes: "Forte em quiz",
              is_active: true,
              active_ads_count: 12,
              scaling_ads_count: 4,
              last_status: "ok",
              last_error: null,
              last_checked_at: null,
              meta_library_url: "https://www.facebook.com/ads/library/?q=concorrente",
            },
          ],
          total: 1,
          page: 1,
          limit: 50,
          total_pages: 1,
        });
      }
      return Promise.resolve({});
    });

    render(
      <ToastProvider>
        <SpyPage userRole="super_admin" />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: /Radar de Concorrentes/i }));
    await waitFor(() => {
      expect(screen.getByText("Concorrente Astral")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByLabelText("Excluir concorrente Concorrente Astral"));
    expect(screen.getByText("Remover concorrente do Radar?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remover concorrente" }));

    await waitFor(() => {
      expect(mockApiRequest).toHaveBeenCalledWith("/api/spy/competitors/5", { method: "DELETE" });
    });
  });

  it("abre modal de Transcrição & Roteiro ao clicar em Transcrever em um anúncio de vídeo", async () => {
    mockApiRequest.mockImplementation((path: string, opts?: RequestInit) => {
      if (path.startsWith("/api/spy/collections")) {
        return Promise.resolve({ items: [], total: 0, page: 1, limit: 100, total_pages: 1 });
      }
      if (path === "/api/spy/ads/10/transcribe" && opts?.method === "POST") {
        return Promise.resolve({
          from_cache: false,
          transcript: {
            full_transcript: "Você já sentiu que repete padrões? Clique abaixo.",
            detected_language: "Português",
            script_sections: [
              { stage: "Gancho (0-3s)", text: "Você já sentiu que repete padrões?", notes: "Ritmo rápido" },
            ],
            full_script_markdown: "[GANCHO]\nVocê já sentiu que repete padrões?",
            transcription_model: "whisper-1",
            script_model: "gpt-5.4-mini",
          },
        });
      }
      if (path.startsWith("/api/spy/ads")) {
        return Promise.resolve({
          items: [
            {
              id: 10,
              collection_id: null,
              collection_name: null,
              external_ad_id: "123",
              source_provider: "manual",
              page_name: "Portal Astral Pro",
              page_url: null,
              ad_library_url: null,
              media_type: "video",
              original_media_url: null,
              storage_backend: "local",
              has_stored_media: false,
              stored_media_endpoint: null,
              thumbnail_url: null,
              ad_copy: "Copy de teste",
              headline: "Título",
              cta_text: null,
              destination_url: null,
              funnel_type: "vsl",
              started_at: null,
              active_days: 20,
              variations_count: 1,
              scale_status: "scaling",
              notes: null,
              tags: [],
              has_transcript: false,
              transcript: null,
              created_at: null,
            },
          ],
          total: 1,
          page: 1,
          limit: 12,
          total_pages: 1,
          summary: { total_saved: 1, scaling_count: 1, b2_configured: false },
        });
      }
      return Promise.resolve({});
    });

    render(
      <ToastProvider>
        <SpyPage userRole="super_admin" />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Transcrever/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Transcrever/i }));

    await waitFor(() => {
      expect(screen.getByText("Gancho (0-3s)")).toBeInTheDocument();
    });
    expect(screen.getByText("Você já sentiu que repete padrões?")).toBeInTheDocument();

    // Alterna para Transcrição Literal
    fireEvent.click(screen.getByRole("button", { name: /Transcrição Literal/i }));
    expect(screen.getByText("Você já sentiu que repete padrões? Clique abaixo.")).toBeInTheDocument();
  });

  it("agrupa criativos do mesmo anunciante no Explorar e exige pop-up de confirmação ao salvar", async () => {
    mockApiRequest.mockImplementation((path: string, opts?: RequestInit) => {
      if (path.startsWith("/api/spy/collections")) {
        return Promise.resolve({
          items: [{ id: 1, name: "Favoritos", description: null, color: "blue", ads_count: 0, created_at: null }],
          total: 1,
          page: 1,
          limit: 100,
          total_pages: 1,
        });
      }
      if (path === "/api/spy/search") {
        return Promise.resolve({
          items: [
            {
              external_ad_id: "ad_a1",
              source_provider: "apify",
              page_name: "Claudia Lisboa",
              page_url: null,
              ad_library_url: "https://www.facebook.com/ads/library/?id=ad_a1",
              media_type: "video",
              original_media_url: null,
              thumbnail_url: null,
              ad_copy: "Criativo 1 da Claudia",
              headline: "Mapa 1",
              cta_text: null,
              destination_url: "https://claudialisboa.com.br/pv",
              funnel_type: "vsl",
              started_at: "2026-12-01",
              active_days: 30,
              variations_count: 2,
              scale_status: "scaling",
            },
            {
              external_ad_id: "ad_a2",
              source_provider: "apify",
              page_name: "Claudia Lisboa",
              page_url: null,
              ad_library_url: "https://www.facebook.com/ads/library/?id=ad_a2",
              media_type: "video",
              original_media_url: null,
              thumbnail_url: null,
              ad_copy: "Criativo 2 da Claudia",
              headline: "Mapa 2",
              cta_text: null,
              destination_url: "https://claudialisboa.com.br/pv2",
              funnel_type: "vsl",
              started_at: "2026-12-10",
              active_days: 20,
              variations_count: 1,
              scale_status: "scaling",
            },
          ],
          total: 2,
          provider_used: "apify",
          fallback_notice: null,
          blocked_reason: null,
          meta_library_url: "https://www.facebook.com/ads/library/?q=astrologia",
        });
      }
      if (path === "/api/spy/ads" && opts?.method === "POST") {
        return Promise.resolve({ item: { id: 55, page_name: "Claudia Lisboa" } });
      }
      if (path.startsWith("/api/spy/ads")) {
        return Promise.resolve({
          items: [],
          total: 0,
          page: 1,
          limit: 12,
          total_pages: 1,
          summary: { total_saved: 0, scaling_count: 0, b2_configured: false },
        });
      }
      return Promise.resolve({});
    });

    render(
      <ToastProvider>
        <SpyPage userRole="super_admin" />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: /Explorar/i }));
    fireEvent.change(screen.getByPlaceholderText(/Digite o tema ou concorrente/i), {
      target: { value: "astrologia" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Buscar Anúncios$/i }));

    await waitFor(() => {
      expect(screen.getByText("2 criativos")).toBeInTheDocument();
    });
    expect(screen.getByText("2 escalando")).toBeInTheDocument();

    // Clica em Salvar na Coleção: deve abrir pop-up de confirmação antes de enviar POST
    const saveBtns = screen.getAllByRole("button", { name: /Salvar na Coleção/i });
    fireEvent.click(saveBtns[0]);
    expect(screen.getByText("Salvar anúncio na coleção?")).toBeInTheDocument();
    expect(mockApiRequest).not.toHaveBeenCalledWith(
      "/api/spy/ads",
      expect.objectContaining({ method: "POST" })
    );

    fireEvent.click(screen.getByRole("button", { name: /Confirmar e Salvar/i }));
    await waitFor(() => {
      expect(mockApiRequest).toHaveBeenCalledWith(
        "/api/spy/ads",
        expect.objectContaining({ method: "POST" })
      );
    });
  });

  it("permite cancelar interpretação IA em andamento via botão Cancelar interpretação", async () => {
    let capturedSignal: AbortSignal | undefined;
    mockApiRequest.mockImplementation((path: string, opts?: RequestInit) => {
      if (path.startsWith("/api/spy/collections")) {
        return Promise.resolve({ items: [], total: 0, page: 1, limit: 100, total_pages: 1 });
      }
      if (path === "/api/spy/ads/10/analyze" && opts?.method === "POST") {
        capturedSignal = opts.signal ?? undefined;
        return new Promise(() => {}); // fica pendente para testar cancelamento
      }
      if (path.startsWith("/api/spy/ads")) {
        return Promise.resolve({
          items: [
            {
              id: 10,
              collection_id: null,
              collection_name: null,
              external_ad_id: "123",
              source_provider: "manual",
              page_name: "Astrologia com Claudia Lisboa",
              page_url: null,
              ad_library_url: null,
              media_type: "video",
              original_media_url: null,
              storage_backend: "local",
              has_stored_media: false,
              stored_media_endpoint: null,
              thumbnail_url: null,
              ad_copy: "Copy de teste",
              headline: "Título",
              cta_text: null,
              destination_url: null,
              funnel_type: "vsl",
              started_at: null,
              active_days: 36,
              variations_count: 2,
              scale_status: "scaling",
              notes: null,
              tags: [],
              has_ai_analysis: false,
              ai_analysis: null,
              created_at: null,
            },
          ],
          total: 1,
          page: 1,
          limit: 12,
          total_pages: 1,
          summary: { total_saved: 1, scaling_count: 1, b2_configured: false },
        });
      }
      return Promise.resolve({});
    });

    render(
      <ToastProvider>
        <SpyPage userRole="super_admin" />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Interpretar IA/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Interpretar IA/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Cancelar interpretação/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Cancelar interpretação/i }));
    expect(capturedSignal?.aborted).toBe(true);
    expect(screen.queryByText(/Interpretando gancho/i)).not.toBeInTheDocument();
  });

  it("exibe links Facebook/Instagram na linha do anunciante e permite bloquear na Blacklist com confirmação", async () => {
    mockApiRequest.mockImplementation((path: string, opts?: RequestInit) => {
      if (path.startsWith("/api/spy/collections")) {
        return Promise.resolve({ items: [], total: 0, page: 1, limit: 100, total_pages: 1 });
      }
      if (path.startsWith("/api/spy/blacklist") && (!opts || opts.method === "GET")) {
        return Promise.resolve({
          items: [
            {
              id: 7,
              page_name: "Loja Antiga",
              normalized_name: "loja antiga",
              page_id: null,
              reason: "E-commerce",
              created_at: "2026-12-31T18:00:00-03:00",
            },
          ],
          total: 1,
          page: 1,
          limit: 50,
          total_pages: 1,
        });
      }
      if (path === "/api/spy/blacklist" && opts?.method === "POST") {
        return Promise.resolve({ item: { id: 8, page_name: "Sete Pétalas" }, already_blocked: false });
      }
      if (path === "/api/spy/search") {
        return Promise.resolve({
          items: [
            {
              external_ad_id: "ad_sp1",
              source_provider: "apify",
              page_name: "Sete Pétalas",
              page_id: "12345",
              page_url: "https://www.facebook.com/setepetalas",
              instagram_url: "https://www.instagram.com/setepetalas/",
              ad_library_url: "https://www.facebook.com/ads/library/?id=ad_sp1",
              media_type: "video",
              original_media_url: null,
              thumbnail_url: null,
              ad_copy: "Planner lunar",
              headline: "Agenda",
              cta_text: null,
              destination_url: "https://setepetalas.com.br",
              funnel_type: "vsl",
              started_at: "2026-12-01",
              active_days: 30,
              variations_count: 1,
              scale_status: "scaling",
            },
          ],
          total: 1,
          provider_used: "apify",
          fallback_notice: null,
          blocked_reason: null,
          meta_library_url: "https://www.facebook.com/ads/library/?q=astrologia",
        });
      }
      if (path.startsWith("/api/spy/ads")) {
        return Promise.resolve({
          items: [],
          total: 0,
          page: 1,
          limit: 12,
          total_pages: 1,
          summary: { total_saved: 0, scaling_count: 0, b2_configured: false },
        });
      }
      return Promise.resolve({});
    });

    render(
      <ToastProvider>
        <SpyPage userRole="super_admin" />
      </ToastProvider>
    );

    // Botão Blacklist no topo
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Blacklist \(1\)/i })).toBeInTheDocument();
    });

    // Busca no Explorar e verifica links Facebook + Instagram
    fireEvent.click(screen.getByRole("button", { name: /Explorar/i }));
    fireEvent.change(screen.getByPlaceholderText(/Digite o tema ou concorrente/i), {
      target: { value: "astrologia" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Buscar Anúncios$/i }));

    await waitFor(() => {
      expect(screen.getByRole("link", { name: /Facebook/i })).toHaveAttribute(
        "href",
        "https://www.facebook.com/setepetalas"
      );
    });
    expect(screen.getByRole("link", { name: /Instagram/i })).toHaveAttribute(
      "href",
      "https://www.instagram.com/setepetalas/"
    );

    // Bloqueia o anunciante com pop-up de confirmação
    fireEvent.click(screen.getByRole("button", { name: /^Bloquear$/i }));
    expect(screen.getByText("Bloquear anunciante na Blacklist?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Confirmar Bloqueio/i }));

    await waitFor(() => {
      expect(mockApiRequest).toHaveBeenCalledWith(
        "/api/spy/blacklist",
        expect.objectContaining({ method: "POST" })
      );
    });
  });

  it("agrupa criativos salvos do mesmo anunciante na aba Minha Coleção", async () => {
    mockApiRequest.mockImplementation((path: string) => {
      if (path.startsWith("/api/spy/collections")) {
        return Promise.resolve({ items: [], total: 0, page: 1, limit: 100, total_pages: 1 });
      }
      if (path.startsWith("/api/spy/blacklist")) {
        return Promise.resolve({ items: [], total: 0, page: 1, limit: 1, total_pages: 1 });
      }
      if (path.startsWith("/api/spy/ads")) {
        return Promise.resolve({
          items: [
            {
              id: 21,
              collection_id: null,
              collection_name: null,
              external_ad_id: "c1",
              source_provider: "apify",
              page_name: "Astrologia com Claudia Lisboa",
              page_url: "https://www.facebook.com/claudialisboa",
              ad_library_url: null,
              media_type: "video",
              original_media_url: null,
              storage_backend: "local",
              has_stored_media: false,
              stored_media_endpoint: null,
              thumbnail_url: null,
              ad_copy: "Mapa do Trabalho",
              headline: "Mapa 1",
              cta_text: null,
              destination_url: null,
              funnel_type: "vsl",
              started_at: null,
              active_days: 17,
              variations_count: 1,
              scale_status: "scaling",
              notes: null,
              tags: [],
              created_at: null,
            },
            {
              id: 22,
              collection_id: null,
              collection_name: null,
              external_ad_id: "c2",
              source_provider: "apify",
              page_name: "Astrologia com Claudia Lisboa",
              page_url: "https://www.facebook.com/claudialisboa",
              ad_library_url: null,
              media_type: "video",
              original_media_url: null,
              storage_backend: "local",
              has_stored_media: false,
              stored_media_endpoint: null,
              thumbnail_url: null,
              ad_copy: "Previsões 2027",
              headline: "Mapa 2",
              cta_text: null,
              destination_url: null,
              funnel_type: "vsl",
              started_at: null,
              active_days: 37,
              variations_count: 1,
              scale_status: "scaling",
              notes: null,
              tags: [],
              created_at: null,
            },
          ],
          total: 2,
          page: 1,
          limit: 12,
          total_pages: 1,
          summary: { total_saved: 2, scaling_count: 2, b2_configured: false },
        });
      }
      return Promise.resolve({});
    });

    render(
      <ToastProvider>
        <SpyPage userRole="super_admin" />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("2 criativos")).toBeInTheDocument();
    });
    expect(screen.getAllByText("Astrologia com Claudia Lisboa").length).toBeGreaterThanOrEqual(2);
  });

  it("exibe controles de paginação real no modal de Blacklist e navega entre páginas", async () => {
    mockApiRequest.mockImplementation((path: string) => {
      if (path.startsWith("/api/spy/collections")) {
        return Promise.resolve({ items: [], total: 0, page: 1, limit: 100, total_pages: 1 });
      }
      if (path.startsWith("/api/spy/blacklist")) {
        const isPage2 = path.includes("page=2");
        return Promise.resolve({
          items: [
            {
              id: isPage2 ? 20 : 10,
              page_name: isPage2 ? "Anunciante Página 2" : "Anunciante Página 1",
              normalized_name: isPage2 ? "anunciante pagina 2" : "anunciante pagina 1",
              page_id: null,
              reason: "E-commerce",
              created_at: "2026-12-31T18:00:00-03:00",
            },
          ],
          total: 12,
          page: isPage2 ? 2 : 1,
          limit: 10,
          total_pages: 2,
        });
      }
      if (path.startsWith("/api/spy/ads")) {
        return Promise.resolve({
          items: [],
          total: 0,
          page: 1,
          limit: 12,
          total_pages: 1,
          summary: { total_saved: 0, scaling_count: 0, b2_configured: false },
        });
      }
      return Promise.resolve({});
    });

    render(
      <ToastProvider>
        <SpyPage userRole="super_admin" />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Blacklist \(12\)/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Blacklist \(12\)/i }));

    await waitFor(() => {
      expect(screen.getByText("Anunciante Página 1")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /^Próxima$/i }));

    await waitFor(() => {
      expect(screen.getByText("Anunciante Página 2")).toBeInTheDocument();
    });
  });

  it("abre Mapa Mental do Funil pela linha do anunciante e permite inspecionar nós da árvore de decisão", async () => {
    mockApiRequest.mockImplementation((path: string) => {
      if (path.startsWith("/api/spy/collections")) {
        return Promise.resolve({ items: [], total: 0, page: 1, limit: 100, total_pages: 1 });
      }
      if (path.startsWith("/api/spy/blacklist")) {
        return Promise.resolve({ items: [], total: 0, page: 1, limit: 1, total_pages: 1 });
      }
      if (path.startsWith("/api/spy/ads")) {
        return Promise.resolve({
          items: [
            {
              id: 30,
              collection_id: null,
              collection_name: null,
              external_ad_id: "fm1",
              source_provider: "apify",
              page_name: "Claudia Lisboa",
              page_url: null,
              ad_library_url: null,
              media_type: "video",
              original_media_url: null,
              storage_backend: "local",
              has_stored_media: false,
              stored_media_endpoint: null,
              thumbnail_url: null,
              ad_copy: "Copy",
              headline: "Mapa",
              cta_text: null,
              destination_url: "https://claudialisboa.com.br/pv",
              funnel_type: "vsl",
              started_at: null,
              active_days: 30,
              variations_count: 2,
              scale_status: "scaling",
              notes: null,
              tags: [],
              has_funnel_snapshot: true,
              funnel_snapshot: {
                funnel_map: {
                  title: "Funil Completo — Claudia Lisboa",
                  summary: "Funil VSL + Combo",
                  generated_by: "antigravity_mcp",
                  nodes: [
                    {
                      id: "n1",
                      parent_id: null,
                      type: "ad",
                      title: "Anúncio Vídeo Gancho",
                      summary: "Gancho forte nos 3s",
                      triggers: ["Urgência de Ano Novo"],
                    },
                    {
                      id: "n2",
                      parent_id: "n1",
                      branch_label: "Clique",
                      type: "checkout",
                      title: "Checkout Combo 2 Mapas",
                      price: "R$ 149,90",
                      modeling_tip: "Usar ancoragem de preço.",
                    },
                  ],
                },
              },
              created_at: null,
            },
          ],
          total: 1,
          page: 1,
          limit: 12,
          total_pages: 1,
          summary: { total_saved: 1, scaling_count: 1, b2_configured: false },
        });
      }
      return Promise.resolve({});
    });

    render(
      <ToastProvider>
        <SpyPage userRole="super_admin" />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Ver Mapa do Funil/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Ver Mapa do Funil/i }));

    await waitFor(() => {
      expect(screen.getByText("Funil Completo — Claudia Lisboa")).toBeInTheDocument();
    });
    expect(screen.getByText("Urgência de Ano Novo")).toBeInTheDocument();

    // Clica no nó do Checkout para ver o Raio-X dele
    fireEvent.click(screen.getByText("Checkout Combo 2 Mapas"));
    expect(screen.getByText(/Usar ancoragem de preço/i)).toBeInTheDocument();
  });

  it("permite gerar Mapa Mental Automático em 1 clique dentro do modal de Funil", async () => {
    mockApiRequest.mockImplementation((path: string, opts?: RequestInit) => {
      if (path.startsWith("/api/spy/collections")) {
        return Promise.resolve({ items: [], total: 0, page: 1, limit: 100, total_pages: 1 });
      }
      if (path.startsWith("/api/spy/blacklist")) {
        return Promise.resolve({ items: [], total: 0, page: 1, limit: 1, total_pages: 1 });
      }
      if (path === "/api/spy/ads/31/generate-funnel-map" && opts?.method === "POST") {
        return Promise.resolve({
          funnel_snapshot: {
            funnel_map: {
              title: "Funil Gerado Automaticamente",
              summary: "Resumo automático",
              generated_by: "openai:gpt-5.4-mini",
              nodes: [
                {
                  id: "n1",
                  parent_id: null,
                  type: "vsl",
                  title: "Página VSL Automática",
                  price: "R$ 47,00",
                  summary: "Página de vendas direta",
                },
              ],
            },
          },
        });
      }
      if (path.startsWith("/api/spy/ads")) {
        return Promise.resolve({
          items: [
            {
              id: 31,
              collection_id: null,
              collection_name: null,
              external_ad_id: "fm2",
              source_provider: "apify",
              page_name: "Personare",
              page_url: null,
              ad_library_url: null,
              media_type: "video",
              original_media_url: null,
              storage_backend: "local",
              has_stored_media: false,
              stored_media_endpoint: null,
              thumbnail_url: null,
              ad_copy: "Copy",
              headline: "Mapa",
              cta_text: null,
              destination_url: "https://personare.com.br",
              funnel_type: "vsl",
              started_at: null,
              active_days: 13,
              variations_count: 1,
              scale_status: "validating",
              notes: null,
              tags: [],
              has_funnel_snapshot: false,
              funnel_snapshot: null,
              created_at: null,
            },
          ],
          total: 1,
          page: 1,
          limit: 12,
          total_pages: 1,
          summary: { total_saved: 1, scaling_count: 0, b2_configured: false },
        });
      }
      return Promise.resolve({});
    });

    render(
      <ToastProvider>
        <SpyPage userRole="super_admin" />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Mapa do Funil$/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /^Mapa do Funil$/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Gerar Mapa Automático/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Gerar Mapa Automático/i }));

    await waitFor(() => {
      expect(screen.getByText("Funil Gerado Automaticamente")).toBeInTheDocument();
    });
    expect(screen.getAllByText("Página VSL Automática").length).toBeGreaterThanOrEqual(1);
  });

  it("exige pop-up de confirmação antes de recapturar um funil já salvo", async () => {
    mockApiRequest.mockImplementation((path: string, opts?: RequestInit) => {
      if (path.startsWith("/api/spy/collections")) {
        return Promise.resolve({ items: [], total: 0, page: 1, limit: 100, total_pages: 1 });
      }
      if (path.startsWith("/api/spy/blacklist")) {
        return Promise.resolve({ items: [], total: 0, page: 1, limit: 1, total_pages: 1 });
      }
      if (path === "/api/spy/ads/40/capture-funnel" && opts?.method === "POST") {
        return Promise.resolve({
          funnel_snapshot: {
            original_url: "https://exemplo.com/funil",
            final_url: "https://exemplo.com/funil",
            http_status: 200,
            title: "Funil Atualizado",
            captured_at: "2026-12-31T19:15:00-03:00",
          },
        });
      }
      if (path.startsWith("/api/spy/ads")) {
        return Promise.resolve({
          items: [
            {
              id: 40,
              collection_id: null,
              collection_name: null,
              external_ad_id: "rf1",
              source_provider: "apify",
              page_name: "Claudia Lisboa",
              page_url: null,
              ad_library_url: null,
              media_type: "video",
              original_media_url: null,
              storage_backend: "local",
              has_stored_media: false,
              stored_media_endpoint: null,
              thumbnail_url: null,
              ad_copy: "Copy",
              headline: "Mapa",
              cta_text: null,
              destination_url: "https://exemplo.com/funil",
              funnel_type: "vsl",
              started_at: null,
              active_days: 20,
              variations_count: 1,
              scale_status: "scaling",
              notes: null,
              tags: [],
              has_funnel_snapshot: true,
              funnel_snapshot: {
                original_url: "https://exemplo.com/funil",
                final_url: "https://exemplo.com/funil",
                http_status: 200,
                title: "Funil Antigo",
                captured_at: "2026-12-31T18:00:00-03:00",
              },
              created_at: null,
            },
          ],
          total: 1,
          page: 1,
          limit: 12,
          total_pages: 1,
          summary: { total_saved: 1, scaling_count: 1, b2_configured: false },
        });
      }
      return Promise.resolve({});
    });

    render(
      <ToastProvider>
        <SpyPage userRole="super_admin" />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Mapa do Funil$/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /^Mapa do Funil$/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Recapturar Funil$/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /^Recapturar Funil$/i }));

    // Deve abrir o pop-up de confirmação antes de disparar POST
    expect(screen.getByText("Recapturar dados do funil?")).toBeInTheDocument();
    expect(mockApiRequest).not.toHaveBeenCalledWith(
      "/api/spy/ads/40/capture-funnel",
      expect.objectContaining({ method: "POST" })
    );

    // Confirma dentro do pop-up
    const btns = screen.getAllByRole("button", { name: /^Recapturar Funil$/i });
    fireEvent.click(btns[btns.length - 1]);

    await waitFor(() => {
      expect(mockApiRequest).toHaveBeenCalledWith(
        "/api/spy/ads/40/capture-funnel",
        expect.objectContaining({ method: "POST" })
      );
    });
  });

  it("salva e restaura automaticamente a última configuração de filtros da aba Explorar", async () => {
    localStorage.clear();
    const first = render(
      <ToastProvider>
        <SpyPage userRole="super_admin" />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: /Explorar/i }));

    fireEvent.change(screen.getByLabelText("Tipo de oferta"), {
      target: { value: "infoproduto" },
    });
    fireEvent.change(screen.getByLabelText("Tipo de mídia na busca"), {
      target: { value: "video" },
    });
    fireEvent.change(screen.getByLabelText("Motor de busca"), {
      target: { value: "apify" },
    });
    fireEvent.change(screen.getByLabelText("Mínimo de dias escalando"), {
      target: { value: "7" },
    });

    first.unmount();

    // Reabre a tela (simulando F5 / novo acesso) e verifica se tudo veio restaurado
    render(
      <ToastProvider>
        <SpyPage userRole="super_admin" />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: /Explorar/i }));

    expect((screen.getByLabelText("Tipo de oferta") as HTMLSelectElement).value).toBe("infoproduto");
    expect((screen.getByLabelText("Tipo de mídia na busca") as HTMLSelectElement).value).toBe("video");
    expect((screen.getByLabelText("Motor de busca") as HTMLSelectElement).value).toBe("apify");
    expect((screen.getByLabelText("Mínimo de dias escalando") as HTMLSelectElement).value).toBe("7");
  });

  it("permite selecionar todos do anunciante e salvar em lote com falha parcial resiliente", async () => {
    localStorage.clear();
    let postCount = 0;
    mockApiRequest.mockImplementation((path: string, opts?: RequestInit) => {
      if (path.startsWith("/api/spy/collections")) {
        return Promise.resolve({ items: [], total: 0, page: 1, limit: 100, total_pages: 1 });
      }
      if (path.startsWith("/api/spy/blacklist")) {
        return Promise.resolve({ items: [], total: 0, page: 1, limit: 1, total_pages: 1 });
      }
      if (path === "/api/spy/search") {
        return Promise.resolve({
          items: [
            {
              external_ad_id: "b1",
              source_provider: "apify",
              page_name: "Kamily Rebelatto",
              page_url: null,
              ad_library_url: null,
              media_type: "video",
              original_media_url: null,
              thumbnail_url: null,
              ad_copy: "Copy 1",
              headline: "Criativo 1",
              cta_text: null,
              destination_url: null,
              funnel_type: "vsl",
              started_at: "2026-12-01",
              active_days: 20,
              variations_count: 1,
              scale_status: "scaling",
            },
            {
              external_ad_id: "b2",
              source_provider: "apify",
              page_name: "Kamily Rebelatto",
              page_url: null,
              ad_library_url: null,
              media_type: "video",
              original_media_url: null,
              thumbnail_url: null,
              ad_copy: "Copy 2",
              headline: "Criativo 2",
              cta_text: null,
              destination_url: null,
              funnel_type: "vsl",
              started_at: "2026-12-05",
              active_days: 16,
              variations_count: 1,
              scale_status: "scaling",
            },
          ],
          total: 2,
          provider_used: "apify",
          fallback_notice: null,
          blocked_reason: null,
          meta_library_url: "https://www.facebook.com/ads/library/?q=kamily",
        });
      }
      if (path === "/api/spy/ads" && opts?.method === "POST") {
        postCount += 1;
        if (postCount === 2) {
          return Promise.reject(new Error("Falha temporária no vídeo 2"));
        }
        return Promise.resolve({ item: { id: 100 + postCount, page_name: "Kamily Rebelatto" } });
      }
      if (path.startsWith("/api/spy/ads")) {
        return Promise.resolve({
          items: [],
          total: 0,
          page: 1,
          limit: 12,
          total_pages: 1,
          summary: { total_saved: 0, scaling_count: 0, b2_configured: false },
        });
      }
      return Promise.resolve({});
    });

    render(
      <ToastProvider>
        <SpyPage userRole="super_admin" />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: /Explorar/i }));
    fireEvent.change(screen.getByPlaceholderText(/Digite o tema ou concorrente/i), {
      target: { value: "kamily" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Buscar Anúncios$/i }));

    await waitFor(() => {
      expect(screen.getAllByRole("button", { name: /Selecionar todos \(2\)/i }).length).toBeGreaterThanOrEqual(1);
    });

    // Seleciona todos do anunciante e abre pop-up em lote
    fireEvent.click(screen.getAllByRole("button", { name: /Selecionar todos \(2\)/i })[0]);
    fireEvent.click(screen.getByRole("button", { name: /Salvar selecionados \(2\)/i }));

    expect(screen.getByText("Salvar 2 anúncios na coleção?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Salvar 2 selecionado\(s\)/i }));

    await waitFor(() => {
      expect(postCount).toBe(2);
    });
    await waitFor(() => {
      expect(screen.getByText(/1 anúncio\(s\) salvo\(s\), 1 com falha/i)).toBeInTheDocument();
    });
  });

  it("Regressão: não baixa vídeos salvos automaticamente ao abrir Minha Coleção e cancela fetch ao desmontar", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    let capturedSignal: AbortSignal | undefined;

    fetchSpy.mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes("/api/spy/ads/99/media")) {
        capturedSignal = init?.signal ?? undefined;
        return new Promise(() => {});
      }
      return Promise.reject(new Error(`Unexpected fetch: ${String(input)}`));
    });

    mockApiRequest.mockImplementation((path: string) => {
      if (path.startsWith("/api/spy/collections")) {
        return Promise.resolve({ items: [], total: 0, page: 1, limit: 100, total_pages: 1 });
      }
      if (path.startsWith("/api/spy/blacklist")) {
        return Promise.resolve({ items: [], total: 0, page: 1, limit: 1, total_pages: 1 });
      }
      if (path.startsWith("/api/spy/ads")) {
        return Promise.resolve({
          items: [
            {
              id: 99,
              collection_id: null,
              collection_name: null,
              external_ad_id: "vid99",
              source_provider: "apify",
              page_name: "Anunciante Pesado",
              page_url: null,
              ad_library_url: null,
              media_type: "video",
              original_media_url: "https://video.xx.fbcdn.net/v/video99.mp4",
              storage_backend: "b2",
              has_stored_media: true,
              stored_media_endpoint: "/api/spy/ads/99/media",
              thumbnail_url: "https://scontent.xx.fbcdn.net/thumb99.jpg",
              ad_copy: "Vídeo pesado",
              headline: "Criativo Pesado",
              cta_text: null,
              destination_url: null,
              funnel_type: "vsl",
              started_at: "2026-12-01",
              active_days: 30,
              variations_count: 1,
              scale_status: "scaling",
              notes: null,
              tags: [],
              created_at: null,
            },
          ],
          total: 1,
          page: 1,
          limit: 12,
          total_pages: 1,
          summary: { total_saved: 1, scaling_count: 1, b2_configured: true },
        });
      }
      return Promise.resolve({});
    });

    const { unmount } = render(
      <ToastProvider>
        <SpyPage userRole="super_admin" />
      </ToastProvider>
    );

    const playBtn = await screen.findByRole("button", {
      name: /Assistir vídeo de Anunciante Pesado/i,
    });
    expect(fetchSpy).not.toHaveBeenCalled();

    fireEvent.click(playBtn);
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/spy/ads/99/media",
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });
    expect(capturedSignal?.aborted).toBe(false);

    unmount();
    expect(capturedSignal?.aborted).toBe(true);
    fetchSpy.mockRestore();
  });

  it("exibe cards com prévia de vídeo (preload=none) e salvar coleção no Radar de Concorrentes", async () => {
    mockApiRequest.mockImplementation((path: string, opts?: RequestInit) => {
      if (path.startsWith("/api/spy/collections")) {
        return Promise.resolve({
          items: [{ id: 1, name: "Favoritos", description: null, color: "blue", ads_count: 0, created_at: null }],
          total: 1,
          page: 1,
          limit: 100,
          total_pages: 1,
        });
      }
      if (path.startsWith("/api/spy/blacklist")) {
        return Promise.resolve({ items: [], total: 0, page: 1, limit: 1, total_pages: 1 });
      }
      if (path.startsWith("/api/spy/competitors/5/check") && opts?.method === "POST") {
        return Promise.resolve({
          competitor: {
            id: 5,
            name: "Kamily Rebelatto",
            search_query: "Kamily Rebelatto",
            page_id: null,
            page_url: null,
            country: "BR",
            notes: null,
            is_active: true,
            active_ads_count: 1,
            scaling_ads_count: 1,
            last_status: "ok",
            last_error: null,
            last_checked_at: "2027-01-01T12:00:00-03:00",
            meta_library_url: "https://www.facebook.com/ads/library/?q=Kamily",
          },
          search_result: {
            items: [
              {
                external_ad_id: "radar_vid_1",
                source_provider: "apify",
                page_name: "Kamily Rebelatto",
                page_url: "https://www.facebook.com/kamily",
                ad_library_url: "https://www.facebook.com/ads/library/?id=radar_vid_1",
                media_type: "video",
                original_media_url: "https://video.xx.fbcdn.net/v/radar1.mp4",
                thumbnail_url: "https://scontent.xx.fbcdn.net/poster1.jpg",
                ad_copy: "Copy do radar",
                headline: "Assista: manifestar do jeito que funciona",
                cta_text: null,
                destination_url: "https://exemplo.com/vsl",
                funnel_type: "vsl",
                started_at: "2026-12-10",
                active_days: 21,
                variations_count: 1,
                scale_status: "scaling",
              },
            ],
            blocked_reason: null,
          },
        });
      }
      if (path.startsWith("/api/spy/competitors")) {
        return Promise.resolve({
          items: [
            {
              id: 5,
              name: "Kamily Rebelatto",
              search_query: "Kamily Rebelatto",
              page_id: null,
              page_url: null,
              country: "BR",
              notes: null,
              is_active: true,
              active_ads_count: 0,
              scaling_ads_count: 0,
              last_status: "pending",
              last_error: null,
              last_checked_at: null,
              meta_library_url: "https://www.facebook.com/ads/library/?q=Kamily",
            },
          ],
          total: 1,
          page: 1,
          limit: 50,
          total_pages: 1,
        });
      }
      if (path.startsWith("/api/spy/ads")) {
        return Promise.resolve({
          items: [],
          total: 0,
          page: 1,
          limit: 12,
          total_pages: 1,
          summary: { total_saved: 0, scaling_count: 0, b2_configured: false },
        });
      }
      return Promise.resolve({});
    });

    const { container } = render(
      <ToastProvider>
        <SpyPage userRole="super_admin" />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: /Radar de Concorrentes/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Verificar agora/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Verificar agora/i }));

    await waitFor(() => {
      expect(screen.getByText("Assista: manifestar do jeito que funciona")).toBeInTheDocument();
    });
    const videoEl = container.querySelector("video");
    expect(videoEl).not.toBeNull();
    expect(videoEl?.getAttribute("preload")).toBe("none");
    expect(videoEl?.getAttribute("poster")).toBe("https://scontent.xx.fbcdn.net/poster1.jpg");
    expect(screen.getByRole("button", { name: /Salvar na Coleção/i })).toBeInTheDocument();
  });
});
