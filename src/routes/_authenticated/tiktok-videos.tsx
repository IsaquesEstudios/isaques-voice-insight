import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { Pencil, Trash2, RefreshCw, UserPlus } from "lucide-react";
import { DashboardShell } from "@/components/dashboard/shell";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { BarraConexaoTikTok } from "@/components/tiktok/conexao-tiktok";

export const Route = createFileRoute("/_authenticated/tiktok-videos")({
  head: () => ({
    meta: [
      { title: "Vídeos do TikTok — Omniasyn" },
      { name: "description", content: "Liste, edite, exclua e convide colaboradores nos seus vídeos do TikTok." },
      { property: "og:title", content: "Vídeos do TikTok — Omniasyn" },
      { property: "og:description", content: "Gerencie seus vídeos do TikTok no Omniasyn." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: VideosTikTok,
});

type Video = { id: string; legenda: string; views: string; curtidas: string; status: string };

// Valores ilustrativos até a conta do TikTok ser conectada.
const INICIAIS: Video[] = [
  { id: "1", legenda: "Como a IA responde seus clientes em segundos", views: "24.310", curtidas: "1.982", status: "Publicado" },
  { id: "2", legenda: "Bastidores do nosso atendimento", views: "9.874", curtidas: "640", status: "Publicado" },
  { id: "3", legenda: "3 erros no WhatsApp da sua empresa", views: "15.120", curtidas: "1.204", status: "Publicado" },
];

function VideosTikTok() {
  const [videos, setVideos] = useState(INICIAIS);
  const [editando, setEditando] = useState<Video | null>(null);
  const [legenda, setLegenda] = useState("");
  const [convite, setConvite] = useState<Video | null>(null);
  const [usuario, setUsuario] = useState("");

  return (
    <DashboardShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Vídeos do TikTok</h1>
            <p className="mt-1 text-sm text-muted-foreground">Seus vídeos públicos, com edição, exclusão e convites de colaboração.</p>
          </div>
          <Badge variant="secondary">Em breve</Badge>
        </div>

        <BarraConexaoTikTok
          escopos={[
            { id: "video.list", uso: "Lista os vídeos públicos da conta." },
            { id: "video.manage", uso: "Edita a legenda, verifica o status da edição e exclui vídeos." },
            { id: "video.collaboration", uso: "Cria e gerencia convites de colaboração nos vídeos." },
          ]}
        />

        <Card className="p-4">
          <h2 className="mb-3 font-semibold text-foreground">Publicações</h2>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Vídeo</TableHead>
                <TableHead className="text-right">Visualizações</TableHead>
                <TableHead className="text-right">Curtidas</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {videos.map((v) => (
                <TableRow key={v.id}>
                  <TableCell>{v.legenda}</TableCell>
                  <TableCell className="text-right">{v.views}</TableCell>
                  <TableCell className="text-right">{v.curtidas}</TableCell>
                  <TableCell><Badge variant="secondary">{v.status}</Badge></TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon" title="Editar legenda" aria-label="Editar legenda"
                        onClick={() => { setEditando(v); setLegenda(v.legenda); }}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" title="Verificar status da edição" aria-label="Verificar status da edição"
                        onClick={() => toast.success(`Status: ${v.status}`)}>
                        <RefreshCw className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" title="Convidar colaborador" aria-label="Convidar colaborador"
                        onClick={() => { setConvite(v); setUsuario(""); }}>
                        <UserPlus className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" title="Excluir vídeo" aria-label="Excluir vídeo"
                        onClick={() => { setVideos(videos.filter((x) => x.id !== v.id)); toast.success("Vídeo excluído."); }}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      </div>

      <Dialog open={!!editando} onOpenChange={(o) => !o && setEditando(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Editar publicação</DialogTitle></DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="tt-legenda">Legenda</Label>
            <Textarea id="tt-legenda" value={legenda} onChange={(e) => setLegenda(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditando(null)}>Cancelar</Button>
            <Button onClick={() => {
              if (!editando) return;
              setVideos(videos.map((x) => x.id === editando.id ? { ...x, legenda, status: "Edição em análise" } : x));
              setEditando(null);
              toast.success("Edição enviada ao TikTok.");
            }}>Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!convite} onOpenChange={(o) => !o && setConvite(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Convidar colaborador</DialogTitle></DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="tt-usuario">Usuário do TikTok</Label>
            <Input id="tt-usuario" value={usuario} onChange={(e) => setUsuario(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConvite(null)}>Cancelar</Button>
            <Button disabled={!usuario.trim()} onClick={() => { setConvite(null); toast.success(`Convite enviado para ${usuario}.`); }}>
              Enviar convite
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardShell>
  );
}
