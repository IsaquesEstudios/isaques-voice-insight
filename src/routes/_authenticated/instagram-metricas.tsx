import { useEffect } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { useInstagram, SeletorContaInstagram } from "@/lib/instagram-conexao";
import { metricasInstagram } from "@/lib/instagram.functions";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Eye, Heart, Users, MessageCircle, Instagram } from "lucide-react";
import { DashboardShell } from "@/components/dashboard/shell";
import { InstagramNavegacao } from "@/components/instagram/instagram-navegacao";
import { RedesSociaisFaixa } from "@/components/whatsapp/whatsapp-navegacao";
import { Alert, Card, Avatar } from "@/design-system/the-cozy-codex-533835";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const Route = createFileRoute("/_authenticated/instagram-metricas")({
  head: () => ({
    meta: [
      { title: "Métricas do Instagram — Omniasyn" },
      { name: "description", content: "Acompanhe alcance, interações, seguidores e publicações do Instagram." },
      { property: "og:title", content: "Métricas do Instagram — Omniasyn" },
      { property: "og:description", content: "Métricas do Instagram na Omniasyn." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MetricasPage,
});

const RESUMO = [
  { nome: "Alcance (7 dias)", valor: "—", icon: Eye },
  { nome: "Interações", valor: "—", icon: Heart },
  { nome: "Seguidores", valor: "—", icon: Users },
  { nome: "Comentários", valor: "—", icon: MessageCircle },
];
const POSTS: { titulo: string; tipo: string; alcance: string; interacoes: string }[] = [];

const fmt = (n: number) => n.toLocaleString("pt-BR");

function MetricasPage() {
  const ig = useInstagram();
  const carregar = useServerFn(metricasInstagram);
  // Cache por conta: ao voltar à página os números aparecem na hora e só interações/publicações são buscadas de novo.
  const metricas = useQuery({
    queryKey: ["instagram-metricas", ig.conexao?.igId], enabled: Boolean(ig.conexao), staleTime: 60_000, placeholderData: keepPreviousData,
    queryFn: () => { if (!ig.conexao) throw new Error("Instagram não conectado."); return carregar({ data: ig.conexao }); },
  });
  useEffect(() => { if (metricas.isError) toast.error(metricas.error instanceof Error ? metricas.error.message : "Falha ao carregar métricas."); }, [metricas.isError, metricas.error]);
  const m = metricas.data;
  const resumo = m ? [
    { ...RESUMO[0], valor: m.alcance === null ? "—" : fmt(m.alcance) },
    { ...RESUMO[1], nome: "Interações (últimos posts)", valor: fmt(m.interacoes) },
    { ...RESUMO[2], valor: fmt(m.seguidores) },
    { ...RESUMO[3], valor: fmt(m.comentarios) },
  ] : RESUMO;
  const posts = m ? m.posts.map((p) => ({ titulo: p.titulo, tipo: p.tipo, alcance: fmt(p.likes), interacoes: fmt(p.likes + p.comentarios) })) : POSTS;
  const semConta = !ig.verificando && !ig.conexao;

  return (
    <DashboardShell>
      <div className="flex flex-col gap-[var(--space-6)]">
        <RedesSociaisFaixa navegacao={<InstagramNavegacao />}>
          <div>
            <h1 className="flex items-center gap-[var(--space-3)] text-[length:var(--text-2xl)] font-[number:var(--weight-bold)] text-foreground"><Instagram className="h-[var(--space-6)] w-[var(--space-6)]" aria-hidden="true" />Configurações</h1>
            <p className="mt-[var(--space-1)] text-[length:var(--text-sm)] text-muted-foreground">
              Instagram
            </p>
            <SeletorContaInstagram ig={ig} />
          </div>
        </RedesSociaisFaixa>

        {semConta ? <Alert variant="warning"><span>Conecte seu Instagram primeiro para ver as métricas. <Link to="/instagram-configuracoes" className="font-[number:var(--weight-semibold)] underline">Ir para Configurações</Link></span></Alert> : null}

        <div className="grid gap-[var(--space-4)] sm:grid-cols-2 xl:grid-cols-4">
          {resumo.map((r) => (
            <Card key={r.nome}>
            <div className="flex items-center gap-[var(--space-4)]">
              <Avatar size="lg" aria-hidden="true"><r.icon className="h-[var(--space-5)] w-[var(--space-5)]" /></Avatar>
              <div>
                <p className="text-[length:var(--text-sm)] text-muted-foreground">{r.nome}</p>
                <p className="text-[length:var(--text-2xl)] font-[number:var(--weight-bold)] text-foreground">{r.valor}</p>
              </div>
            </div>
            </Card>
          ))}
        </div>

        <section>
          <h2 className="mb-[var(--space-3)] font-[number:var(--weight-semibold)] text-foreground">Publicações {metricas.isFetching && m ? <span className="text-[length:var(--text-sm)] font-[number:var(--weight-normal)] text-muted-foreground" role="status">Atualizando…</span> : null}</h2>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Publicação</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead className="text-right">Curtidas</TableHead>
                <TableHead className="text-right">Interações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {posts.length === 0 ? <TableRow><TableCell colSpan={4}>{ig.verificando || metricas.isPending && ig.conexao ? "Carregando publicações…" : ig.conexao ? "Nenhuma publicação encontrada." : "Instagram não conectado."}</TableCell></TableRow> : null}
              {posts.map((p, i) => (
                <TableRow key={`${p.titulo}-${i}`}>
                  <TableCell>{p.titulo}</TableCell>
                  <TableCell>{p.tipo}</TableCell>
                  <TableCell className="text-right">{p.alcance}</TableCell>
                  <TableCell className="text-right">{p.interacoes}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      </div>
    </DashboardShell>
  );
}
