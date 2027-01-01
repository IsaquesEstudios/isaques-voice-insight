import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createFileRoute } from "@tanstack/react-router";
import { apoio, FalhaCarregar, mensagem, PaginaRedeGoogle } from "@/components/redes-google/pagina";
import { EditorResposta } from "@/components/redes-google/resposta";
import { Button, Card } from "@/design-system/the-cozy-codex-533835";
import { enviarRespostaYoutube, listarComentariosYoutube, sugerirRespostaYoutube } from "@/lib/youtube.functions";

export const Route = createFileRoute("/_authenticated/youtube-comentarios")({
  head: () => ({ meta: [
    { title: "Comentários do YouTube — Omniasyn" }, { name: "description", content: "Leia e responda os comentários do canal." },
    { property: "og:title", content: "Comentários do YouTube — Omniasyn" }, { property: "og:description", content: "Leia e responda os comentários do canal." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: ComentariosYoutubePage,
});

function ComentariosYoutubePage() { return <PaginaRedeGoogle servico="youtube" nome="Comentários"><Conteudo /></PaginaRedeGoogle>; }

function Conteudo() {
  const listar = useServerFn(listarComentariosYoutube), sugerir = useServerFn(sugerirRespostaYoutube), enviar = useServerFn(enviarRespostaYoutube);
  const [aberto, setAberto] = useState<string | null>(null);
  // O YouTube demora a devolver a resposta nova: ela aparece aqui na hora.
  const [enviadas, setEnviadas] = useState<Record<string, string[]>>({});
  const consulta = useInfiniteQuery({ queryKey: ["dados-youtube", "comentarios"], initialPageParam: null as string | null, queryFn: ({ pageParam }) => listar({ data: { pagina: pageParam } }), getNextPageParam: (p) => p.proxima, staleTime: 60_000, retry: false });
  const itens = consulta.data?.pages.flatMap((p) => p.itens) ?? [];
  return <>
    {consulta.isError ? <FalhaCarregar texto={mensagem(consulta.error, "Não foi possível carregar os comentários.")} tentar={() => void consulta.refetch()} />
      : !itens.length ? <p className={apoio} role="status">{consulta.isPending ? "Carregando comentários…" : "Seu canal ainda não recebeu comentários. Quando alguém comentar, a mensagem aparece aqui."}</p> : null}
    <ul className="flex flex-col gap-[var(--space-3)]">
      {itens.map((c) => <li key={c.id}><Card>
        <div className="flex flex-col gap-[var(--space-3)]">
          <div className="min-w-0">
            <p className="font-[number:var(--weight-semibold)] text-foreground">{c.autor}</p>
            <p className={apoio}>{c.em ? `${new Date(c.em).toLocaleDateString("pt-BR")} · ` : ""}{c.videoId ? <a className="underline" href={`https://www.youtube.com/watch?v=${encodeURIComponent(c.videoId)}&lc=${encodeURIComponent(c.id)}`} target="_blank" rel="noreferrer">{c.videoTitulo}</a> : c.videoTitulo}</p>
          </div>
          <p className="max-w-[75ch] whitespace-pre-wrap break-words text-foreground">{c.texto}</p>
          {[...c.respostas, ...(enviadas[c.id] ?? []).filter((t) => !c.respostas.some((r) => r.texto === t)).map((texto, i) => ({ id: `nova-${i}`, autor: "Sua resposta", texto }))].map((r) =>
            <div key={r.id} className="ml-[var(--space-5)] max-w-[75ch] rounded-md bg-muted p-[var(--space-3)] text-[length:var(--text-sm)]"><p className="font-[number:var(--weight-medium)] text-foreground">{r.autor}</p><p className="whitespace-pre-wrap break-words text-foreground">{r.texto}</p></div>)}
          {aberto === c.id ? <EditorResposta id={c.id} sugerir={() => sugerir({ data: { id: c.id } })} enviar={(texto) => enviar({ data: { id: c.id, texto } })}
              aoEnviar={(texto) => { setEnviadas((e) => ({ ...e, [c.id]: [...(e[c.id] ?? []), texto] })); setAberto(null); }} />
            : c.podeResponder ? <div><Button type="button" size="sm" variant="outline" onClick={() => setAberto(c.id)}>Responder</Button></div> : <p className={apoio}>Este comentário não aceita respostas.</p>}
        </div>
      </Card></li>)}
    </ul>
    {consulta.hasNextPage ? <div><Button type="button" variant="outline" disabled={consulta.isFetchingNextPage} onClick={() => void consulta.fetchNextPage()}>{consulta.isFetchingNextPage ? "Carregando…" : "Carregar mais"}</Button></div> : null}
  </>;
}
