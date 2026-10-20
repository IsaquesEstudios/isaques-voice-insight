import { createFileRoute } from "@tanstack/react-router";
import html from "@/content/termos";

export const Route = createFileRoute("/termos")({
  head: () => ({
    meta: [
      { title: "Termos de Serviço — Omniasyn" },
      { name: "description", content: "Termos e condições de uso da plataforma Omniasyn." },
      { property: "og:title", content: "Termos de Serviço — Omniasyn" },
      { property: "og:description", content: "Termos e condições de uso da plataforma Omniasyn." },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Pagina,
});

function Pagina() {
  return (
    <main className="min-h-screen bg-background">
      <article className="legal-doc mx-auto max-w-4xl px-4 py-10" dangerouslySetInnerHTML={{ __html: html }} />
    </main>
  );
}
