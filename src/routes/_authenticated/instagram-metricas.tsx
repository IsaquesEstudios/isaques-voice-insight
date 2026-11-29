import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { useInstagram, BarraConexaoInstagram } from "@/lib/instagram-conexao";
import { metricasInstagram } from "@/lib/instagram.functions";
import { createFileRoute } from "@tanstack/react-router";
import { Eye, Heart, Users, MessageCircle, Instagram } from "lucide-react";
import { DashboardShell } from "@/components/dashboard/shell";
import { InstagramNavegacao } from "@/components/instagram/instagram-navegacao";
import { RedesSociaisFaixa } from "@/components/whatsapp/whatsapp-navegacao";
import { Card, Avatar } from "@/design-system/the-cozy-codex-533835";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const Route = createFileRoute("/_authenticated/instagram-metricas")({
  head: () => ({
    meta: [
      { title: "Configurações do Instagram — Omniasyn" },
      { name: "description", content: "Conecte sua conta do Instagram e acompanhe alcance, interações e seguidores." },
      { property: "og:title", content: "Configurações do Instagram — Omniasyn" },
      { property: "og:description", content: "Conexão da conta e métricas do Instagram na Omniasyn." },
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
  const [resumo, setResumo] = useState(RESUMO);
  const [posts, setPosts] = useState(POSTS);

  useEffect(() => {
    if (!ig.conexao) {
      setResumo(RESUMO);
      setPosts(POSTS);
      return;
    }
    let ativo = true;
    setResumo(RESUMO);
    setPosts([]);
    carregar({ data: ig.conexao })
      .then((m) => {
        if (!ativo) return;
        setResumo([
          { ...RESUMO[0], valor: m.alcance === null ? "—" : fmt(m.alcance) },
          { ...RESUMO[1], nome: "Interações (últimos posts)", valor: fmt(m.interacoes) },
          { ...RESUMO[2], valor: fmt(m.seguidores) },
          { ...RESUMO[3], valor: fmt(m.comentarios) },
        ]);
        setPosts(m.posts.map((p) => ({ titulo: p.titulo, tipo: p.tipo, alcance: fmt(p.likes), interacoes: fmt(p.likes + p.comentarios) })));
      })
      .catch((e) => { if (ativo) toast.error(e instanceof Error ? e.message : "Falha ao carregar métricas."); });
    return () => { ativo = false; };
  }, [ig.conexao]);

  return (
    <DashboardShell>
      <div className="flex flex-col gap-[var(--space-6)]">
        <RedesSociaisFaixa navegacao={<InstagramNavegacao />}>
          <div>
            <h1 className="flex items-center gap-[var(--space-3)] text-[length:var(--text-2xl)] font-[number:var(--weight-bold)] text-foreground"><Instagram className="h-[var(--space-6)] w-[var(--space-6)]" aria-hidden="true" />Configurações</h1>
            <p className="mt-[var(--space-1)] text-[length:var(--text-sm)] text-muted-foreground">
              Instagram
            </p>
          </div>
        </RedesSociaisFaixa>

        <BarraConexaoInstagram ig={ig} />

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
          <h2 className="mb-[var(--space-3)] font-[number:var(--weight-semibold)] text-foreground">Publicações</h2>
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
              {posts.length === 0 ? <TableRow><TableCell colSpan={4}>{ig.conexao ? "Nenhuma publicação carregada." : "Instagram não conectado."}</TableCell></TableRow> : null}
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
