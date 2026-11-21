import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { ImageIcon, Clapperboard, Send, Upload, Link2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useInstagram, BarraConexaoInstagram } from "@/lib/instagram-conexao";
import {
  criarPublicacaoInstagram,
  statusPublicacaoInstagram,
  publicarInstagram,
  prepararUploadInstagram,
  removerMidiaInstagram,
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
  const preparar = useServerFn(prepararUploadInstagram);
  const remover = useServerFn(removerMidiaInstagram);
  const [origem, setOrigem] = useState<"upload" | "link">("upload");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [tipo, setTipo] = useState<Tipo>("IMAGE");
  const [url, setUrl] = useState("");
  const [legenda, setLegenda] = useState("");
  const [etapa, setEtapa] = useState("");
  const [link, setLink] = useState("");
  const seletorArquivo = useRef<HTMLInputElement>(null);

  async function enviar() {
    if (!ig.conexao) return toast.error("Conecte o Instagram antes de publicar.");
    setLink("");
    let caminho = "";
    try {
      if (origem === "upload") {
        if (!arquivo) throw new Error("Escolha um arquivo.");
        setEtapa("Enviando arquivo…");
        const p = await preparar({ data: { nome: arquivo.name, tipo } });
        caminho = p.caminho;
        const { error } = await supabase.storage
          .from("instagram-midia")
          .uploadToSignedUrl(p.caminho, p.token, arquivo, { contentType: arquivo.type || undefined });
        if (error) throw new Error("Falha ao enviar o arquivo. Verifique o tamanho (até 100 MB).");
      }
      setEtapa("Enviando mídia para o Instagram…");
      const { containerId } = await criar({
        data: { ...ig.conexao, tipo, legenda, ...(caminho ? { arquivo: caminho } : { url: url.trim() }) },
      });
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
      setArquivo(null);
      toast.success("Publicado no Instagram.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao publicar.");
    } finally {
      // O arquivo só existia para o Instagram baixar: apaga logo após publicar (ou falhar).
      if (caminho) await remover({ data: { caminho } }).catch(() => undefined);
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
                onClick={() => { setTipo("IMAGE"); setArquivo(null); }}
                disabled={ocupado}
              >
                <ImageIcon className="h-4 w-4" /> Foto
              </Button>
              <Button
                type="button"
                variant={tipo === "REELS" ? "default" : "outline"}
                onClick={() => { setTipo("REELS"); setArquivo(null); }}
                disabled={ocupado}
              >
                <Clapperboard className="h-4 w-4" /> Reels (vídeo)
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <Label>Origem do arquivo</Label>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant={origem === "upload" ? "default" : "outline"}
                onClick={() => {
                  setOrigem("upload");
                  // Abre a seleção de arquivos no mesmo clique (exigido pelo navegador).
                  seletorArquivo.current?.click();
                }}
                disabled={ocupado}
              >
                <Upload className="h-4 w-4" /> Enviar do computador
              </Button>
              <Button
                type="button"
                variant={origem === "link" ? "default" : "outline"}
                onClick={() => setOrigem("link")}
                disabled={ocupado}
              >
                <Link2 className="h-4 w-4" /> Usar link
              </Button>
            </div>
          </div>

          <input
            ref={seletorArquivo}
            key={`${tipo}-${link}`}
            id="ig-arquivo"
            type="file"
            className="sr-only"
            tabIndex={-1}
            accept={tipo === "IMAGE" ? "image/jpeg,image/jpg" : "video/mp4,video/quicktime"}
            onChange={(e) => {
              setArquivo(e.target.files?.[0] ?? null);
              setOrigem("upload");
            }}
            disabled={ocupado}
          />

          {origem === "upload" ? (
            <div className="space-y-2">
              <Label htmlFor="ig-arquivo">{tipo === "IMAGE" ? "Foto (JPEG)" : "Vídeo (MP4 ou MOV)"}</Label>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => seletorArquivo.current?.click()}
                  disabled={ocupado}
                >
                  <Upload className="h-4 w-4" /> {arquivo ? "Trocar arquivo" : "Escolher arquivo"}
                </Button>
                <span className="text-sm text-muted-foreground">
                  {arquivo ? arquivo.name : "Nenhum arquivo escolhido"}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Até 100 MB. O arquivo é apagado dos nossos servidores assim que for publicado.
              </p>
            </div>
          ) : (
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
          )}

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
            <Button onClick={enviar} disabled={ocupado || !ig.conexao || (origem === "upload" ? !arquivo : !url.trim())}>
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
