import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { useInstagram, BarraConexaoInstagram } from "@/lib/instagram-conexao";
import { listarComentariosInstagram, responderComentarioInstagram, enviarDirectInstagram } from "@/lib/instagram.functions";
import { createFileRoute } from "@tanstack/react-router";
import { MessageSquare, Lock, Send } from "lucide-react";
import { DashboardShell } from "@/components/dashboard/shell";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/_authenticated/instagram-comentarios")({
  head: () => ({
    meta: [
      { title: "Comentários do Instagram — Omniasyn" },
      { name: "description", content: "Responda comentários publicamente ou por mensagem privada." },
      { property: "og:title", content: "Comentários do Instagram — Omniasyn" },
      { property: "og:description", content: "Comentários e respostas privadas do Instagram." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ComentariosPage,
});

type Comentario = {
  id: string;
  usuario: string;
  post: string;
  texto: string;
  respostas: { tipo: "publica" | "privada"; texto: string }[];
};

const INICIAIS: Comentario[] = [
  { id: "1", usuario: "@ana.souza", post: "Lançamento da nova coleção", texto: "Quanto custa? 😍", respostas: [] },
  { id: "2", usuario: "@joao.p", post: "Lançamento da nova coleção", texto: "Tem entrega para Curitiba?", respostas: [] },
  { id: "3", usuario: "@carla.m", post: "Dicas da semana", texto: "Quero saber mais!", respostas: [] },
];

function ComentariosPage() {
  const ig = useInstagram();
  const listar = useServerFn(listarComentariosInstagram);
  const publica = useServerFn(responderComentarioInstagram);
  const privada = useServerFn(enviarDirectInstagram);
  const [lista, setLista] = useState<Comentario[]>(INICIAIS);
  const [textos, setTextos] = useState<Record<string, string>>({});
  const [auto, setAuto] = useState(true);

  useEffect(() => {
    if (!ig.conexao) return setLista(INICIAIS);
    listar({ data: ig.conexao })
      .then((r) => setLista(r.map((c) => ({ ...c, respostas: [] }))))
      .catch((e) => toast.error(e instanceof Error ? e.message : "Falha ao carregar comentários."));
  }, [ig.conexao]);

  async function responder(id: string, tipo: "publica" | "privada") {
    const t = (textos[id] ?? "").trim();
    if (!t) return;
    if (ig.conexao) {
      try {
        if (tipo === "publica") await publica({ data: { ...ig.conexao, commentId: id, texto: t } });
        else await privada({ data: { ...ig.conexao, commentId: id, texto: t } });
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Falha ao responder.");
        return;
      }
    }
    setLista((l) => l.map((c) => (c.id === id ? { ...c, respostas: [...c.respostas, { tipo, texto: t }] } : c)));
    setTextos((s) => ({ ...s, [id]: "" }));
  }

  return (
    <DashboardShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Comentários do Instagram</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Veja os comentários das suas publicações e responda em público ou por mensagem privada no Direct.
            </p>
          </div>
          <Badge variant="secondary">Em breve</Badge>
        </div>

        <BarraConexaoInstagram ig={ig} />

        <Card className="flex items-center justify-between gap-4 p-4">
          <div>
            <p className="font-medium text-foreground">Resposta privada automática</p>
            <p className="text-sm text-muted-foreground">
              Quando alguém comentar, a IA envia uma mensagem no Direct da pessoa.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Switch id="auto-dm" checked={auto} onCheckedChange={setAuto} />
            <Label htmlFor="auto-dm">{auto ? "Ativo" : "Pausado"}</Label>
          </div>
        </Card>

        <div className="space-y-4">
          {lista.map((c) => (
            <Card key={c.id} className="space-y-3 p-4">
              <div className="flex items-start gap-3">
                <MessageSquare className="mt-1 h-5 w-5 text-primary" />
                <div>
                  <p className="text-sm text-foreground">
                    <span className="font-medium">{c.usuario}</span> {c.texto}
                  </p>
                  <p className="text-xs text-muted-foreground">Publicação: {c.post}</p>
                </div>
              </div>
              {c.respostas.map((r, i) => (
                <div key={i} className="ml-8 rounded-md bg-muted p-2 text-sm text-foreground">
                  <Badge variant={r.tipo === "privada" ? "default" : "outline"} className="mr-2">
                    {r.tipo === "privada" ? "Direct" : "Pública"}
                  </Badge>
                  {r.texto}
                </div>
              ))}
              <div className="ml-8 space-y-2">
                <Label htmlFor={`resp-${c.id}`}>Sua resposta</Label>
                <Textarea
                  id={`resp-${c.id}`}
                  rows={2}
                  value={textos[c.id] ?? ""}
                  onChange={(e) => setTextos((s) => ({ ...s, [c.id]: e.target.value }))}
                />
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => responder(c.id, "publica")}>
                    <Send className="h-4 w-4" /> Responder publicamente
                  </Button>
                  <Button size="sm" onClick={() => responder(c.id, "privada")}>
                    <Lock className="h-4 w-4" /> Enviar no Direct
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </div>
    </DashboardShell>
  );
}
