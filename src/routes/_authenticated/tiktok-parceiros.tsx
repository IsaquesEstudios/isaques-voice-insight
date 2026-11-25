import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { Send } from "lucide-react";
import { DashboardShell } from "@/components/dashboard/shell";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { BarraConexaoTikTok } from "@/components/tiktok/conexao-tiktok";

export const Route = createFileRoute("/_authenticated/tiktok-parceiros")({
  head: () => ({
    meta: [
      { title: "Parceiros do TikTok — Omniasyn" },
      { name: "description", content: "Estatísticas diárias de criadores parceiros e envio de eventos." },
      { property: "og:title", content: "Parceiros do TikTok — Omniasyn" },
      { property: "og:description", content: "Acompanhe criadores parceiros do TikTok no Omniasyn." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ParceirosTikTok,
});

// Valores ilustrativos até a conta do TikTok ser conectada.
const CRIADORES = [
  { nome: "@clinicavida", dia: "24/11", views: "3.410", seguidores: "+58" },
  { nome: "@lojamoda", dia: "24/11", views: "7.902", seguidores: "+131" },
  { nome: "@academiafit", dia: "24/11", views: "2.115", seguidores: "+27" },
];

const EVENTOS = [
  { evento: "Lead captado pela IA", parceiro: "@clinicavida", qtd: 12 },
  { evento: "Reunião agendada", parceiro: "@lojamoda", qtd: 4 },
];

function ParceirosTikTok() {
  return (
    <DashboardShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Parceiros do TikTok</h1>
            <p className="mt-1 text-sm text-muted-foreground">Estatísticas dos criadores parceiros e eventos enviados em nome deles.</p>
          </div>
          <Badge variant="secondary">Em breve</Badge>
        </div>

        <BarraConexaoTikTok
          escopos={[
            { id: "smb.creator_data.read", uso: "Lê as estatísticas diárias dos criadores parceiros autorizados." },
            { id: "smb.partner_event.write", uso: "Envia eventos em lote em nome dos parceiros autorizados." },
          ]}
        />

        <Card className="p-4">
          <h2 className="mb-3 font-semibold text-foreground">Estatísticas diárias dos criadores</h2>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Criador</TableHead>
                <TableHead>Dia</TableHead>
                <TableHead className="text-right">Visualizações</TableHead>
                <TableHead className="text-right">Novos seguidores</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {CRIADORES.map((c) => (
                <TableRow key={c.nome}>
                  <TableCell>{c.nome}</TableCell>
                  <TableCell>{c.dia}</TableCell>
                  <TableCell className="text-right">{c.views}</TableCell>
                  <TableCell className="text-right">{c.seguidores}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>

        <Card className="p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold text-foreground">Eventos para enviar</h2>
            <Button onClick={() => toast.success(`${EVENTOS.length} eventos enviados em lote ao TikTok.`)}>
              <Send className="h-4 w-4" /> Enviar em lote
            </Button>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Evento</TableHead>
                <TableHead>Parceiro</TableHead>
                <TableHead className="text-right">Quantidade</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {EVENTOS.map((e) => (
                <TableRow key={e.evento}>
                  <TableCell>{e.evento}</TableCell>
                  <TableCell>{e.parceiro}</TableCell>
                  <TableCell className="text-right">{e.qtd}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      </div>
    </DashboardShell>
  );
}
