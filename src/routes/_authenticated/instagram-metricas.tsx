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

function MetricasPage() {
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

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {RESUMO.map((r) => (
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
                <TableHead className="text-right">Alcance</TableHead>
                <TableHead className="text-right">Interações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {POSTS.map((p) => (
                <TableRow key={p.titulo}>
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
