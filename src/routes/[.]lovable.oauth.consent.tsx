import { createFileRoute, redirect, type ErrorComponentProps } from "@tanstack/react-router";
import { useState } from "react";
import { Alert, Button, Card } from "@/design-system/the-cozy-codex-533835";
import { BrandLogo } from "@/components/brand-logo";
import { getSupabaseBrowser } from "@/integrations/supabase/browser";

type Detalhes = { client?: { name?: string | null } | null; redirect_url?: string | null; redirect_to?: string | null } | null;
type Resultado = { data: Detalhes; error: { message: string } | null };
// As funções de autorização ainda não têm tipos estáveis no cliente de login.
type ApiOAuth = {
  getAuthorizationDetails: (id: string) => Promise<Resultado>;
  approveAuthorization: (id: string) => Promise<Resultado>;
  denyAuthorization: (id: string) => Promise<Resultado>;
};
const oauth = () => (getSupabaseBrowser().auth as unknown as { oauth: ApiOAuth }).oauth;

export const Route = createFileRoute("/.lovable/oauth/consent")({
  // A sessão fica no navegador; no servidor todo mundo pareceria deslogado.
  ssr: false,
  head: () => ({ meta: [{ title: "Autorizar conexão — Omniasyn" }, { name: "robots", content: "noindex" }] }),
  validateSearch: (s: Record<string, unknown>) => ({
    authorization_id: typeof s["authorization_id"] === "string" ? s["authorization_id"] : "",
  }),
  beforeLoad: async ({ search, location }) => {
    if (!search.authorization_id) throw new Error("O pedido de conexão está incompleto. Volte ao aplicativo e inicie a conexão de novo.");
    const { data } = await getSupabaseBrowser().auth.getSession();
    if (!data.session) throw redirect({ to: "/", search: { next: location.pathname + location.searchStr } });
  },
  loader: async ({ location }) => {
    const id = new URLSearchParams(location.searchStr).get("authorization_id") ?? "";
    const { data, error } = await oauth().getAuthorizationDetails(id);
    if (error) throw new Error("Este pedido de conexão expirou ou não é válido. Volte ao aplicativo e inicie a conexão de novo.");
    const imediato = data?.redirect_url ?? data?.redirect_to;
    if (imediato && !data?.client) throw redirect({ href: imediato });
    return data;
  },
  component: Consentimento,
  errorComponent: ({ error }: ErrorComponentProps) => (
    <main className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-md">
        <Alert variant="destructive">{error instanceof Error ? error.message : "Não foi possível carregar o pedido de conexão."}</Alert>
      </div>
    </main>
  ),
});

function Consentimento() {
  const detalhes = Route.useLoaderData();
  const { authorization_id } = Route.useSearch();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const app = detalhes?.client?.name || "um aplicativo";

  async function decidir(aprovar: boolean) {
    setOcupado(true);
    setErro(null);
    const { data, error } = aprovar ? await oauth().approveAuthorization(authorization_id) : await oauth().denyAuthorization(authorization_id);
    const destino = data?.redirect_url ?? data?.redirect_to;
    if (error || !destino) {
      setOcupado(false);
      setErro("Não foi possível concluir. Volte ao aplicativo e inicie a conexão de novo.");
      return;
    }
    window.location.href = destino;
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="flex w-full max-w-md flex-col gap-6">
        <BrandLogo className="self-start" />
        <Card variant="default">
          <div className="flex flex-col gap-4">
            <h1 className="text-xl font-semibold text-foreground">Conectar {app} à sua conta</h1>
            <p className="text-sm text-muted-foreground">
              {app} poderá usar o painel em seu nome: ler e enviar mensagens, consultar leads e agenda, publicar no Instagram,
              configurar assistentes e gerenciar a equipe, com as mesmas permissões do seu acesso.
            </p>
            <p className="text-sm text-muted-foreground">Autorize somente se foi você quem iniciou esta conexão.</p>
            {erro && <Alert variant="destructive">{erro}</Alert>}
            <div role="status" className="sr-only">{ocupado ? "Processando" : ""}</div>
            <div className="flex flex-wrap gap-3">
              <Button variant="primary" disabled={ocupado} onClick={() => decidir(true)}>Autorizar</Button>
              <Button variant="outline" disabled={ocupado} onClick={() => decidir(false)}>Recusar</Button>
            </div>
          </div>
        </Card>
      </div>
    </main>
  );
}
