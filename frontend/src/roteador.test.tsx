import { RouterProvider } from "@tanstack/react-router";
import { render, screen, waitFor } from "@testing-library/react";
import type { AuthContextProps } from "react-oidc-context";
import { beforeEach, describe, expect, it, vi } from "vitest";

// As páginas têm testes próprios; aqui interessa só para onde cada endereço leva.
vi.mock("./paginas/entrada", () => ({ PaginaEntrada: () => <p>página de entrada</p> }));
vi.mock("./paginas/inicio", () => ({ PaginaInicio: () => <p>painel</p> }));

function sessao(isAuthenticated: boolean, signinRedirect = vi.fn()): AuthContextProps {
  return { isAuthenticated, signinRedirect } as unknown as AuthContextProps;
}

// O roteador é um objeto único do módulo: reimportar a cada teste equivale a uma
// carga de página nova, sem a tela do teste anterior. A navegação não é
// aguardada porque, sem sessão, a guarda nunca termina de propósito (o navegador
// sai para o Keycloak); os testes esperam pelo efeito na tela.
async function abrir(endereco: string, auth: AuthContextProps): Promise<void> {
  vi.resetModules();
  const { roteador } = await import("./roteador");
  window.history.replaceState(null, "", endereco);
  render(<RouterProvider router={roteador} context={{ auth }} />);
  void roteador.navigate({ href: endereco, replace: true });
}

describe("roteador", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/");
  });

  it("a raiz mostra a entrada para quem não tem sessão", async () => {
    await abrir("/", sessao(false));

    expect(await screen.findByText("página de entrada")).toBeInTheDocument();
  });

  it("a raiz leva direto ao painel quem já tem sessão", async () => {
    await abrir("/", sessao(true));

    expect(await screen.findByText("painel")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/inicio");
  });

  it("o painel manda para o Keycloak quem não tem sessão, sem renderizar nada protegido", async () => {
    const signinRedirect = vi.fn().mockResolvedValue(undefined);

    await abrir("/inicio", sessao(false, signinRedirect));

    await waitFor(() => expect(signinRedirect).toHaveBeenCalled());
    expect(screen.queryByText("painel")).not.toBeInTheDocument();
  });

  it("Keycloak fora do ar vira tela de erro com a causa", async () => {
    const signinRedirect = vi.fn().mockRejectedValue(new Error("Keycloak indisponível"));

    await abrir("/inicio", sessao(false, signinRedirect));

    expect(await screen.findByText("Não foi possível abrir esta página")).toBeInTheDocument();
    expect(screen.getByText("Keycloak indisponível")).toBeInTheDocument();
  });

  it("/callback digitado à mão volta para a entrada", async () => {
    await abrir("/callback", sessao(false));

    expect(await screen.findByText("página de entrada")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/");
  });

  it("endereço desconhecido mostra a tela de página não encontrada", async () => {
    await abrir("/nao-existe", sessao(true));

    expect(await screen.findByText("Página não encontrada")).toBeInTheDocument();
  });
});
