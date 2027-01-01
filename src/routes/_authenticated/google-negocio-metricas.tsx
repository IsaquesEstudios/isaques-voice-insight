import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createFileRoute } from "@tanstack/react-router";
import { GraficoDias, numero, Numeros, SeletorPeriodo } from "@/components/redes-google/metricas";
import { FalhaCarregar, mensagem, PaginaRedeGoogle } from "@/components/redes-google/pagina";
import { NaoVerificada } from "@/components/redes-google/nao-verificada";
import { buscarMetricasNegocio } from "@/lib/google-negocio.functions";
import type { PeriodoDias } from "@/lib/redes-google-regras";

export const Route = createFileRoute("/_authenticated/google-negocio-metricas")({
  head: () => ({ meta: [
    { title: "Métricas do Google Meu Negócio — Omniasyn" }, { name: "description", content: "Acompanhe como as pessoas encontram a empresa na busca e no Maps." },
    { property: "og:title", content: "Métricas do Google Meu Negócio — Omniasyn" }, { property: "og:description", content: "Acompanhe como as pessoas encontram a empresa na busca e no Maps." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: MetricasNegocioPage,
});

function MetricasNegocioPage() { return <PaginaRedeGoogle servico="google_negocio" nome="Métricas"><Conteudo /></PaginaRedeGoogle>; }

function Conteudo() {
  const [dias, setDias] = useState<PeriodoDias>(28);
  const buscar = useServerFn(buscarMetricasNegocio);
  const consulta = useQuery({ queryKey: ["dados-google_negocio", "metricas", dias], queryFn: () => buscar({ data: { dias } }), staleTime: 5 * 60_000, retry: false, placeholderData: keepPreviousData });
  const m = consulta.data;
  return <>
    <SeletorPeriodo dias={dias} mudar={setDias} atualizando={consulta.isFetching} />
    {consulta.isError ? <FalhaCarregar texto={mensagem(consulta.error, "Não foi possível carregar as métricas.")} tentar={() => void consulta.refetch()} /> : null}
    {m ? <>
      {m.verificada ? null : <NaoVerificada />}
      <Numeros itens={[
        { nome: "Aparições na busca", valor: numero(m.busca) }, { nome: "Aparições no Maps", valor: numero(m.maps) }, { nome: "Ligações", valor: numero(m.ligacoes) },
        { nome: "Pedidos de rota", valor: numero(m.rotas) }, { nome: "Cliques no site", valor: numero(m.site) },
      ]} />
      <GraficoDias nome="Aparições" dados={m.porDia} />
    </> : null}
  </>;
}
