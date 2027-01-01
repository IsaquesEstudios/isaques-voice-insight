import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createFileRoute } from "@tanstack/react-router";
import { GraficoDias, numero, Numeros, SeletorPeriodo } from "@/components/redes-google/metricas";
import { apoio, FalhaCarregar, mensagem, PaginaRedeGoogle, titulo } from "@/components/redes-google/pagina";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { PeriodoDias } from "@/lib/redes-google-regras";
import { buscarMetricasYoutube } from "@/lib/youtube.functions";

export const Route = createFileRoute("/_authenticated/youtube-metricas")({
  head: () => ({ meta: [
    { title: "Métricas do YouTube — Omniasyn" }, { name: "description", content: "Acompanhe visualizações, tempo assistido e inscritos do canal." },
    { property: "og:title", content: "Métricas do YouTube — Omniasyn" }, { property: "og:description", content: "Acompanhe visualizações, tempo assistido e inscritos do canal." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: MetricasYoutubePage,
});

function MetricasYoutubePage() { return <PaginaRedeGoogle servico="youtube" nome="Métricas"><Conteudo /></PaginaRedeGoogle>; }

const horas = (minutos: number) => (minutos < 60 ? `${numero(minutos)} min` : `${(minutos / 60).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} h`);

function Conteudo() {
  const [dias, setDias] = useState<PeriodoDias>(28);
  const buscar = useServerFn(buscarMetricasYoutube);
  const consulta = useQuery({ queryKey: ["dados-youtube", "metricas", dias], queryFn: () => buscar({ data: { dias } }), staleTime: 5 * 60_000, retry: false, placeholderData: keepPreviousData });
  const m = consulta.data;
  return <>
    <SeletorPeriodo dias={dias} mudar={setDias} atualizando={consulta.isFetching} />
    {consulta.isError ? <FalhaCarregar texto={mensagem(consulta.error, "Não foi possível carregar as métricas.")} tentar={() => void consulta.refetch()} /> : null}
    {m ? <>
      <Numeros itens={[
        { nome: "Visualizações", valor: numero(m.visualizacoes) }, { nome: "Tempo assistido", valor: horas(m.minutos) }, { nome: "Inscritos ganhos", valor: numero(m.inscritosGanhos) },
        { nome: "Inscritos perdidos", valor: numero(m.inscritosPerdidos) }, { nome: "Total de inscritos", valor: m.inscritos === null ? "Oculto no canal" : numero(m.inscritos) },
      ]} />
      <GraficoDias nome="Visualizações" dados={m.porDia} />
      <section className="flex flex-col gap-[var(--space-3)]">
        <h2 className={titulo}>Vídeos mais vistos</h2>
        {m.videos.length ? <Table><TableHeader><TableRow><TableHead>Vídeo</TableHead><TableHead className="text-right">Visualizações</TableHead><TableHead className="text-right">Tempo assistido</TableHead></TableRow></TableHeader>
          <TableBody>{m.videos.map((v) => <TableRow key={v.id}><TableCell><a className="underline" href={`https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}`} target="_blank" rel="noreferrer">{v.titulo}</a></TableCell><TableCell className="text-right tabular-nums">{numero(v.visualizacoes)}</TableCell><TableCell className="text-right tabular-nums">{horas(v.minutos)}</TableCell></TableRow>)}</TableBody></Table>
          : <p className={apoio}>Nenhum vídeo foi assistido neste período.</p>}
      </section>
    </> : null}
  </>;
}
