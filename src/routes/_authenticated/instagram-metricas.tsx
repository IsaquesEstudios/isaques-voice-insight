import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { useInstagram, BarraConexaoInstagram } from "@/lib/instagram-conexao";
import { metricasInstagram } from "@/lib/instagram.functions";
import { createFileRoute } from "@tanstack/react-router";
import { Eye, Heart, Users, MessageCircle } from "lucide-react";
import { DashboardShell } from "@/components/dashboard/shell";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const Route = createFileRoute("/_authenticated/instagram-metricas")({
  head: () => ({
    meta: [
      { title: "Métricas do Instagram — Omniasyn" },
      { name: "description", content: "Alcance, interações e seguidores da sua conta do Instagram." },
      { property: "og:title", content: "Métricas do Instagram — Omniasyn" },
      { property: "og:description", content: "Métricas da conta e das publicações do Instagram." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MetricasPage,
});

// Valores ilustrativos até a conta do Instagram ser conectada.
const RESUMO = [
  { nome: "Alcance (7 dias)", valor: "12.480", icon: Eye },
  { nome: "Interações", valor: "1.326", icon: Heart },
  { nome: "Seguidores", valor: "3.904", icon: Users },
  { nome: "Comentários", valor: "214", icon: MessageCircle },
];

const POSTS = [
  { titulo: "Lançamento da nova coleção", tipo: "Reels", alcance: "5.210", interacoes: "640" },
  { titulo: "Dicas da semana", tipo: "Carrossel", alcance: "3.870", interacoes: "412" },
  { titulo: "Bastidores do atendimento", tipo: "Foto", alcance: "2.140", interacoes: "198" },
];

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
    carregar({ data: ig.conexao })
      .then((m) => {
        setResumo([
          { ...RESUMO[0], valor: m.alcance === null ? "—" : fmt(m.alcance) },
          { ...RESUMO[1], nome: "Interações (últimos posts)", valor: fmt(m.interacoes) },
          { ...RESUMO[2], valor: fmt(m.seguidores) },
          { ...RESUMO[3], valor: fmt(m.comentarios) },
        ]);
        setPosts(m.posts.map((p) => ({ titulo: p.titulo, tipo: p.tipo, alcance: fmt(p.likes), interacoes: fmt(p.likes + p.comentarios) })));
      })
      .catch((e) => toast.error(e instanceof Error ? e.message : "Falha ao carregar métricas."));
  }, [ig.conexao]);

  return (
    <DashboardShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Métricas do Instagram</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Acompanhe o alcance e as interações da conta e de cada publicação.
            </p>
          </div>
          <Badge variant="secondary">Em breve</Badge>
        </div>

        <BarraConexaoInstagram ig={ig} />

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {resumo.map((r) => (
            <Card key={r.nome} className="flex items-center gap-4 p-5">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/15 text-primary">
                <r.icon className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">{r.nome}</p>
                <p className="text-2xl font-bold text-foreground">{r.valor}</p>
              </div>
            </Card>
          ))}
        </div>

        <Card className="p-4">
          <h2 className="mb-3 font-semibold text-foreground">Publicações</h2>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Publicação</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead className="text-right">{ig.conexao ? "Curtidas" : "Alcance"}</TableHead>
                <TableHead className="text-right">Interações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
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
        </Card>
      </div>
    </DashboardShell>
  );
}
