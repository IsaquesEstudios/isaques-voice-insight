import { createFileRoute } from "@tanstack/react-router";
import html from "@/content/privacidade";

export const Route = createFileRoute("/privacidade")({
  head: () => ({
    meta: [
      { title: "Política de Privacidade — Omniasyn" },
      { name: "description", content: "Como a Omniasyn coleta, usa e protege seus dados." },
      { property: "og:title", content: "Política de Privacidade — Omniasyn" },
      { property: "og:description", content: "Como a Omniasyn coleta, usa e protege seus dados." },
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
