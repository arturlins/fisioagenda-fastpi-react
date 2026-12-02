import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Aplicacao } from "./aplicacao";

const oidc = vi.hoisted(() => ({
  estado: {} as Record<string, unknown>,
  propriedades: {} as Record<string, unknown>,
}));

vi.mock("react-oidc-context", () => ({
  AuthProvider: ({ children, ...propriedades }: { children: ReactNode }) => {
    oidc.propriedades = propriedades;
    return children;
  },
  useAuth: () => oidc.estado,
}));

// O roteador tem teste próprio; aqui interessa o que vem antes dele.
vi.mock("@tanstack/react-router", () => ({ RouterProvider: () => <p>rotas</p> }));
vi.mock("./roteador", () => ({ roteador: {} }));

const config = {
  keycloakUrl: "https://auth.exemplo.test",
  realm: "fisioagenda",
  clientId: "fisioagenda-web",
  apiUrl: "https://api.exemplo.test",
};

describe("Aplicacao", () => {
  beforeEach(() => {
    oidc.estado = { isLoading: false, isAuthenticated: false, error: undefined };
  });

  it("espera a sessão ser verificada antes de montar as rotas", () => {
    oidc.estado = { ...oidc.estado, isLoading: true };

    render(<Aplicacao config={config} />);

    expect(screen.getByRole("status")).toHaveTextContent("Carregando");
    expect(screen.queryByText("rotas")).not.toBeInTheDocument();
  });

  it("falha no login vira tela de erro com a opção de tentar de novo", async () => {
    const signinRedirect = vi.fn().mockResolvedValue(undefined);
    oidc.estado = { ...oidc.estado, error: new Error("state inválido"), signinRedirect };

    render(<Aplicacao config={config} />);
    await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));

    expect(screen.getByText("Não foi possível concluir o login")).toBeInTheDocument();
    expect(screen.getByText("state inválido")).toBeInTheDocument();
    expect(signinRedirect).toHaveBeenCalledOnce();
  });

  it("erro residual não derruba quem já tem sessão", () => {
    oidc.estado = { ...oidc.estado, isAuthenticated: true, error: new Error("renovação falhou") };

    render(<Aplicacao config={config} />);

    expect(screen.getByText("rotas")).toBeInTheDocument();
  });

  it("aponta o OIDC para o realm configurado", () => {
    render(<Aplicacao config={config} />);

    expect(oidc.propriedades.authority).toBe("https://auth.exemplo.test/realms/fisioagenda");
    expect(oidc.propriedades.client_id).toBe("fisioagenda-web");
  });

  it("depois do login tira code e state da URL", () => {
    window.history.replaceState(null, "", "/callback?code=segredo&state=abc");
    render(<Aplicacao config={config} />);

    (oidc.propriedades.onSigninCallback as () => void)();

    expect(window.location.pathname).toBe("/inicio");
    expect(window.location.search).toBe("");
  });
});
