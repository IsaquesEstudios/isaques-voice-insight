import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createFileRoute } from "@tanstack/react-router";
import { Star } from "lucide-react";
import { NaoVerificada } from "@/components/redes-google/nao-verificada";
import { apoio, FalhaCarregar, mensagem, PaginaRedeGoogle } from "@/components/redes-google/pagina";
import { EditorResposta } from "@/components/redes-google/resposta";
import { Button, Card } from "@/design-system/the-cozy-codex-533835";
import { enviarRespostaAvaliacao, listarAvaliacoes, sugerirRespostaAvaliacao } from "@/lib/google-negocio.functions";

export const Route = createFileRoute("/_authenticated/google-negocio-avaliacoes")({
  head: () => ({ meta: [
    { title: "Avaliações do Google Meu Negócio — Omniasyn" }, { name: "description", content: "Leia e responda as avaliações da empresa no Google." },
    { property: "og:title", content: "Avaliações do Google Meu Negócio — Omniasyn" }, { property: "og:description", content: "Leia e responda as avaliações da empresa no Google." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: AvaliacoesPage,
});

function AvaliacoesPage() { return <PaginaRedeGoogle servico="google_negocio" nome="Avaliações"><Conteudo /></PaginaRedeGoogle>; }

function Nota({ nota }: { nota: number }) {
  return <span role="img" aria-label={nota ? `${nota} de 5 estrelas` : "Sem nota"} className="flex gap-[var(--space-1)]">{[1, 2, 3, 4, 5].map((n) => <Star key={n} aria-hidden="true" className={`h-4 w-4 ${n <= nota ? "fill-current text-warning" : "text-muted-foreground"}`} />)}</span>;
}

function Conteudo() {
  const listar = useServerFn(listarAvaliacoes), sugerir = useServerFn(sugerirRespostaAvaliacao), enviar = useServerFn(enviarRespostaAvaliacao);
  const [aberta, setAberta] = useState<string | null>(null), [enviadas, setEnviadas] = useState<Record<string, string>>({});
  const consulta = useInfiniteQuery({ queryKey: ["dados-google_negocio", "avaliacoes"], initialPageParam: null as string | null, queryFn: ({ pageParam }) => listar({ data: { pagina: pageParam } }), getNextPageParam: (p) => p.proxima, staleTime: 60_000, retry: false });
  const primeira = consulta.data?.pages[0], itens = consulta.data?.pages.flatMap((p) => p.itens) ?? [];
  return <>
    {primeira && !primeira.verificada ? <NaoVerificada /> : null}
    {primeira?.total ? <p className="text-foreground"><strong className="tabular-nums">{primeira.media?.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) ?? "—"}</strong> de média em {primeira.total.toLocaleString("pt-BR")} {primeira.total === 1 ? "avaliação" : "avaliações"}</p> : null}
    {consulta.isError ? <FalhaCarregar texto={mensagem(consulta.error, "Não foi possível carregar as avaliações.")} tentar={() => void consulta.refetch()} />
      : !itens.length ? <p className={apoio} role="status">{consulta.isPending ? "Carregando avaliações…" : "A empresa ainda não tem avaliações. O link para pedir a primeira está em Configurações."}</p> : null}
    <ul className="flex flex-col gap-[var(--space-3)]">
      {itens.map((a) => {
        const resposta = enviadas[a.id] ?? a.resposta;
        return <li key={a.id}><Card>
          <div className="flex flex-col gap-[var(--space-3)]">
            <div className="flex flex-wrap items-center gap-x-[var(--space-3)] gap-y-[var(--space-1)]"><p className="font-[number:var(--weight-semibold)] text-foreground">{a.autor}</p><Nota nota={a.nota} />{a.em ? <span className={apoio}>{new Date(a.em).toLocaleDateString("pt-BR")}</span> : null}</div>
            {a.texto ? <p className="max-w-[75ch] whitespace-pre-wrap break-words text-foreground">{a.texto}</p> : <p className={apoio}>Deixou só a nota, sem comentário.</p>}
            {aberta === a.id ? <EditorResposta id={a.id} inicial={resposta ?? ""} rotuloEnviar={resposta ? "Atualizar resposta" : "Responder"} sugerir={() => sugerir({ data: { id: a.id } })} enviar={(texto) => enviar({ data: { id: a.id, texto } })}
                aoEnviar={(texto) => { setEnviadas((e) => ({ ...e, [a.id]: texto })); setAberta(null); }} />
              : <>
                {resposta ? <div className="ml-[var(--space-5)] max-w-[75ch] rounded-md bg-muted p-[var(--space-3)] text-[length:var(--text-sm)]"><p className="font-[number:var(--weight-medium)] text-foreground">Resposta da empresa</p><p className="whitespace-pre-wrap break-words text-foreground">{resposta}</p></div> : null}
                <div><Button type="button" size="sm" variant="outline" onClick={() => setAberta(a.id)}>{resposta ? "Editar resposta" : "Responder"}</Button></div>
              </>}
          </div>
        </Card></li>;
      })}
    </ul>
    {consulta.hasNextPage ? <div><Button type="button" variant="outline" disabled={consulta.isFetchingNextPage} onClick={() => void consulta.fetchNextPage()}>{consulta.isFetchingNextPage ? "Carregando…" : "Carregar mais"}</Button></div> : null}
  </>;
}
