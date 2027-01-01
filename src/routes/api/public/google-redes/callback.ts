import { createFileRoute } from "@tanstack/react-router";
import { PAGINA_CONFIGURACOES, type ServicoGoogle } from "@/lib/redes-google-regras";

export const Route = createFileRoute("/api/public/google-redes/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { COOKIE_CONEXAO, concluirConexao, lerEstado } = await import("@/lib/redes-google-conexao.server");
        const voltar = (servico: ServicoGoogle, resultado: string) => new Response(null, { status: 302, headers: {
          Location: `${PAGINA_CONFIGURACOES[servico]}?google=${resultado}`,
          "Set-Cookie": `${COOKIE_CONEXAO}=; Path=/api/public/google-redes; Max-Age=0; HttpOnly; Secure; SameSite=Lax`,
        } });
        const url = new URL(request.url);
        const codigo = new RegExp(`(?:^|;\\s*)${COOKIE_CONEXAO}=([\\w-]+)`).exec(request.headers.get("cookie") ?? "")?.[1];
        const estado = await lerEstado(url.searchParams.get("state") ?? "", codigo);
        if (!estado) return voltar((url.searchParams.get("state") ?? "").split(".")[1] === "google_negocio" ? "google_negocio" : "youtube", "erro");
        const code = url.searchParams.get("code");
        if (!code) return voltar(estado.servico, url.searchParams.get("error") === "access_denied" ? "cancelado" : "erro");
        return voltar(estado.servico, await concluirConexao(estado.userId, estado.servico, code).catch((e) => {
          console.error("google redes callback", e instanceof Error ? e.message : "falha");
          return "erro" as const;
        }));
      },
    },
  },
});
