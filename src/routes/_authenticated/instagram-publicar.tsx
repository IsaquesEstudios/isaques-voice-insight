import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { ImageIcon, Clapperboard, Send } from "lucide-react";
import { useInstagram, BarraConexaoInstagram } from "@/lib/instagram-conexao";
import {
  criarPublicacaoInstagram,
  statusPublicacaoInstagram,
  publicarInstagram,
} from "@/lib/instagram.functions";
import { DashboardShell } from "@/components/dashboard/shell";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/_authenticated/instagram-publicar")({
  head: () => ({
    meta: [
      { title: "Publicar no Instagram — Omniasyn" },
      { name: "description", content: "Publique fotos e Reels na sua conta comercial do Instagram." },
      { property: "og:title", content: "Publicar no Instagram — Omniasyn" },
      { property: "og:description", content: "Publicação de fotos e Reels no Instagram pela Omniasyn." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PublicarPage,
});

type Tipo = "IMAGE" | "REELS";
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

function PublicarPage() {
  const ig = useInstagram();
  const criar = useServerFn(criarPublicacaoInstagram);
  const status = useServerFn(statusPublicacaoInstagram);
  const publicar = useServerFn(publicarInstagram);
  const [tipo, setTipo] = useState<Tipo>("IMAGE");
  const [url, setUrl] = useState("");
  const [legenda, setLegenda] = useState("");
  const [etapa, setEtapa] = useState("");
  const [link, setLink] = useState("");

  async function enviar() {
    if (!ig.conexao) return toast.error("Conecte o Instagram antes de publicar.");
    setLink("");
    try {
      setEtapa("Enviando mídia para o Instagram…");
      const { containerId } = await criar({ data: { ...ig.conexao, tipo, url: url.trim(), legenda } });
      setEtapa(tipo === "REELS" ? "Processando o vídeo no Instagram…" : "Preparando a publicação…");
      for (let i = 0; i < 60; i++) {
        const s = await status({ data: { ...ig.conexao, containerId } });
        if (s.status === "FINISHED") break;
        if (s.status === "ERROR" || s.status === "EXPIRED") {
          throw new Error(`O Instagram não aceitou a mídia. ${s.detalhe}`.trim());
        }
        if (i === 59) throw new Error("O processamento demorou demais. Tente novamente em alguns minutos.");
        await esperar(5000);
      }
      setEtapa("Publicando…");
      const r = await publicar({ data: { ...ig.conexao, containerId } });
      setLink(r.permalink);
      setLegenda("");
      setUrl("");
      toast.success("Publicado no Instagram.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao publicar.");
    } finally {
      setEtapa("");
    }
  }

  const ocupado = !!etapa;

  return (
    <DashboardShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Publicar no Instagram</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Publique uma foto ou um Reels na sua conta comercial do Instagram.
            </p>
          </div>
          <Badge variant="secondary">Em breve</Badge>
        </div>

        <BarraConexaoInstagram ig={ig} />

        <Card className="space-y-5 p-5">
          <div className="space-y-2">
            <Label>Tipo de publicação</Label>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant={tipo === "IMAGE" ? "default" : "outline"}
                onClick={() => setTipo("IMAGE")}
                disabled={ocupado}
              >
                <ImageIcon className="h-4 w-4" /> Foto
              </Button>
              <Button
                type="button"
                variant={tipo === "REELS" ? "default" : "outline"}
                onClick={() => setTipo("REELS")}
                disabled={ocupado}
              >
                <Clapperboard className="h-4 w-4" /> Reels (vídeo)
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="ig-url">{tipo === "IMAGE" ? "Link da foto (JPEG)" : "Link do vídeo (MP4)"}</Label>
            <Input
              id="ig-url"
              placeholder="https://"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              disabled={ocupado}
            />
            <p className="text-xs text-muted-foreground">
              O arquivo precisa estar em um link público para o Instagram conseguir baixar.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="ig-legenda">Legenda</Label>
            <Textarea
              id="ig-legenda"
              rows={4}
              maxLength={2200}
              value={legenda}
              onChange={(e) => setLegenda(e.target.value)}
              disabled={ocupado}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={enviar} disabled={ocupado || !url.trim() || !ig.conexao}>
              <Send className="h-4 w-4" /> {ocupado ? "Publicando…" : "Publicar agora"}
            </Button>
            <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
              {etapa}
              {!etapa && link ? (
                <a href={link} target="_blank" rel="noreferrer" className="font-medium text-primary underline">
                  Ver publicação no Instagram
                </a>
              ) : null}
            </p>
          </div>
        </Card>
      </div>
    </DashboardShell>
  );
}
