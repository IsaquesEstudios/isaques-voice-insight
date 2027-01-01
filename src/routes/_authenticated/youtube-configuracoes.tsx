import { createFileRoute } from "@tanstack/react-router";
import { ConexaoGoogleCard } from "@/components/redes-google/conexao";
import { PaginaRedeGoogle } from "@/components/redes-google/pagina";

export const Route = createFileRoute("/_authenticated/youtube-configuracoes")({
  head: () => ({ meta: [
    { title: "Configurações do YouTube — Omniasyn" }, { name: "description", content: "Conecte o canal do YouTube ao Omniasyn." },
    { property: "og:title", content: "Configurações do YouTube — Omniasyn" }, { property: "og:description", content: "Conecte o canal do YouTube ao Omniasyn." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: ConfiguracoesYoutubePage,
});

function ConfiguracoesYoutubePage() { return <PaginaRedeGoogle servico="youtube" nome="Configurações"><ConexaoGoogleCard servico="youtube" /></PaginaRedeGoogle>; }
