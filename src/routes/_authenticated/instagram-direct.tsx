import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { useInstagram, BarraConexaoInstagram } from "@/lib/instagram-conexao";
import { listarDirectInstagram, enviarDirectInstagram } from "@/lib/instagram.functions";
import { createFileRoute } from "@tanstack/react-router";
import { Bot, Send, Instagram, Menu } from "lucide-react";
import { DashboardShell } from "@/components/dashboard/shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/design-system/the-cozy-codex-533835";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/_authenticated/instagram-direct")({
  head: () => ({
    meta: [
      { title: "Direct do Instagram — Omniasyn" },
      { name: "description", content: "Atendimento no Direct do Instagram com IA e atendente humano." },
      { property: "og:title", content: "Direct do Instagram — Omniasyn" },
      { property: "og:description", content: "Mensagens do Instagram com IA na Omniasyn." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DirectPage,
});

type Msg = { de: "cliente" | "ia" | "humano"; texto: string; hora: string };
type Conversa = { id: string; nome: string; usuario: string; msgs: Msg[]; clienteId?: string };

function hora() {
  return new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

function DirectPage() {
  const ig = useInstagram();
  const listar = useServerFn(listarDirectInstagram);
  const enviarFn = useServerFn(enviarDirectInstagram);
  const [conversas, setConversas] = useState<Conversa[]>([]);
  const [ativaId, setAtivaId] = useState("");
  const [texto, setTexto] = useState("");
  const ativa = conversas.find((c) => c.id === ativaId) ?? conversas[0];

  const [erro, setErro] = useState<string | null>(null);
  const [atualizando, setAtualizando] = useState(false);

  async function carregar(silencioso = false) {
    if (!ig.conexao) return;
    if (!silencioso) setAtualizando(true);
    try {
      const r = await listar({ data: ig.conexao });
      setConversas(r);
      setErro(null);
      setAtivaId((atual) => (r.some((c) => c.id === atual) ? atual : (r[0]?.id ?? "")));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha ao carregar o Direct.");
    } finally {
      if (!silencioso) setAtualizando(false);
    }
  }

  useEffect(() => {
    if (!ig.conexao) {
      setConversas([]);
      setAtivaId("");
      setErro(null);
      return;
    }
    setConversas([]);
    carregar();
    const t = setInterval(() => carregar(true), 15000);
    return () => clearInterval(t);
  }, [ig.conexao]);

  async function enviar() {
    const t = texto.trim();
    if (!t || !ativa || !ig.conexao) return;
    if (ig.conexao) {
      try {
        await enviarFn({ data: { ...ig.conexao, recipientId: ativa.clienteId, texto: t } });
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Falha ao enviar.");
        return;
      }
    }
    setConversas((cs) =>
      cs.map((c) => (c.id === ativa.id ? { ...c, msgs: [...c.msgs, { de: "humano", texto: t, hora: hora() }] } : c)),
    );
    setTexto("");
  }

  return (
    <DashboardShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Direct do Instagram</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Responda às mensagens da sua conta do Instagram.
            </p>
          </div>
        </div>

        <BarraConexaoInstagram ig={ig} />

        {ig.conexao && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">As conversas são atualizadas automaticamente a cada 15 segundos.</p>
            <Button variant="outline" onClick={() => carregar()} disabled={atualizando}>
              {atualizando ? "Atualizando..." : "Atualizar agora"}
            </Button>
          </div>
        )}

        {ig.conexao && erro && (
          <Card className="space-y-2 p-4 text-sm" role="alert">
            <p className="font-medium text-destructive">
              Não foi possível carregar as mensagens do Instagram.
            </p>
            <p role="alert">{erro}</p>
            <p className="text-muted-foreground">
              Se o acesso às mensagens estiver desativado: para conseguirmos o acesso às mensagens, acesse o seu perfil no aplicativo do Instagram e toque nas três
              barras no topo <Menu className="inline h-4 w-4 align-[-2px]" aria-hidden="true" />. Na seção{" "}
              <span className="font-medium">“Como outras pessoas interagem com você”</span>, toque em{" "}
              <span className="font-medium">Mensagens e respostas a stories</span> →{" "}
              <span className="font-medium">Pedidos de contato</span> e ative{" "}
              <span className="font-medium">Permitir acesso às mensagens</span>.
            </p>
          </Card>
        )}

        {!ativa ? (
          <Card className="p-6 text-sm text-muted-foreground">
            {ig.carregando || atualizando ? "Carregando conversas..." : !ig.conexao ? "Instagram não conectado." : "Nenhuma conversa encontrada no Direct."}
          </Card>
        ) : (
        <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
          <Card className="p-2">
            {conversas.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setAtivaId(c.id)}
                className={`flex w-full items-center gap-3 rounded-md p-3 text-left ${c.id === ativaId ? "bg-accent" : "hover:bg-muted"}`}
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/15 text-primary">
                  <Instagram className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">{c.nome}</p>
                  <p className="truncate text-xs text-muted-foreground">{c.msgs[c.msgs.length - 1]?.texto}</p>
                </div>
              </button>
            ))}
          </Card>

          <Card className="flex min-h-[520px] flex-col">
            <div className="flex items-center justify-between border-b p-4">
              <div>
                <p className="font-medium text-foreground">{ativa.nome}</p>
                <p className="text-xs text-muted-foreground">{ativa.usuario}</p>
              </div>

            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {ativa.msgs.map((m, i) => (
                <div key={i} className={`flex ${m.de === "cliente" ? "justify-start" : "justify-end"}`}>
                  <div
                    className={`max-w-[70%] rounded-lg px-3 py-2 text-sm ${m.de === "cliente" ? "bg-muted text-foreground" : "bg-primary text-primary-foreground"}`}
                  >
                    {m.de === "ia" && (
                      <span className="mb-1 flex items-center gap-1 text-xs opacity-80">
                        <Bot className="h-3 w-3" /> Assistente IA
                      </span>
                    )}
                    <p>{m.texto}</p>
                    <p className="mt-1 text-right text-xs opacity-70">{m.hora}</p>
                  </div>
                </div>
              ))}
            </div>
            <form
              className="flex gap-2 border-t p-4"
              onSubmit={(e) => {
                e.preventDefault();
                enviar();
              }}
            >
              <Label htmlFor="msg-direct" className="sr-only">Mensagem</Label>
              <Input id="msg-direct" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escreva uma resposta" />
              <Button type="submit">
                <Send className="h-4 w-4" /> Enviar
              </Button>
            </form>
          </Card>
        </div>
        )}
      </div>
    </DashboardShell>
  );
}
