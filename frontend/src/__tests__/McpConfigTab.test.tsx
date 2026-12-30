import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { McpConfigTab } from "../components/McpConfigTab";
import { ToastProvider } from "../components/ToastProvider";

describe("McpConfigTab", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("exibe URL do MCP, snippet JSON, lista de tokens e abre modal de criação e confirmação de exclusão", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/mcp/info")) {
        return {
          ok: true,
          json: async () => ({
            mcp_url: "https://lucroadscrassus.aryaraj.shop/api/mcp",
            protocol: "Streamable HTTP (JSON-RPC 2.0)",
            auth_header: "Authorization: Bearer <SEU_TOKEN_MCP>",
            scopes: [
              { key: "read_summary", label: "Leitura — Resumo e KPIs", description: "Resumo" },
              { key: "write_meta", label: "Escrita — Controlar Meta Ads", description: "Escrita" },
            ],
            client_config_example: {
              mcpServers: {
                lucroads: { url: "https://lucroadscrassus.aryaraj.shop/api/mcp" },
              },
            },
          }),
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({
          items: [
            {
              id: 10,
              name: "Agente Principal",
              token_prefix: "lcr_mcp_abcd12****",
              scopes: ["read_summary", "read_meta"],
              is_active: true,
              is_expired: false,
              status: "active",
              expires_at: null,
              last_used_at: null,
              created_at: "2026-12-30T20:00:00-03:00",
            },
          ],
          total: 1,
          page: 1,
          limit: 50,
          total_pages: 1,
        }),
      } as Response;
    });

    render(
      <ToastProvider>
        <McpConfigTab />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue("https://lucroadscrassus.aryaraj.shop/api/mcp")).toBeInTheDocument();
    });
    expect(screen.getByText("Agente Principal")).toBeInTheDocument();
    expect(screen.getByText("lcr_mcp_abcd12****")).toBeInTheDocument();

    // Abre modal de criação de token
    fireEvent.click(screen.getByRole("button", { name: /Novo Token MCP/i }));
    expect(screen.getByRole("dialog", { name: "Novo Token MCP" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    // Abre pop-up de confirmação de exclusão
    fireEvent.click(screen.getByRole("button", { name: /Excluir token Agente Principal/i }));
    expect(screen.getByText(/Tem certeza que deseja excluir permanentemente/i)).toBeInTheDocument();
  });
});
