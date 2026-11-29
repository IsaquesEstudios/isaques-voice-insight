import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { useInstagram } from "@/lib/instagram-conexao";
import { listarDirectInstagram, enviarDirectInstagram } from "@/lib/instagram.functions";
import { createFileRoute } from "@tanstack/react-router";
import { Bot, Send, MessageCircle, ArrowLeft } from "lucide-react";
import { DashboardShell } from "@/components/dashboard/shell";
import { Alert, Avatar, Button, Input } from "@/design-system/the-cozy-codex-533835";
import "@/components/instagram-direct.css";

export const Route = createFileRoute("/_authenticated/instagram-direct")({
  head: () => ({
    meta: [
      { title: "Direct — Omniasyn" },
      { name: "description", content: "Atendimento no Direct do Instagram com IA e atendente humano." },
      { property: "og:title", content: "Direct — Omniasyn" },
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
      <div className="instagram-direct-page">
        <h1 className="instagram-direct-title"><MessageCircle aria-hidden="true" />Direct</h1>
        <div className="instagram-direct-chat grid lg:grid-cols-4">
          <aside aria-label="Conversas do Instagram" className={`instagram-direct-list lg:col-span-1 ${ativaId ? "hidden lg:block" : ""}`}>
            {conversas.map((c) => (
              <div key={c.id} className="instagram-direct-list-item">
                <Button className="w-full" variant={c.id === ativaId ? "secondary" : "ghost"} onClick={() => setAtivaId(c.id)} aria-pressed={c.id === ativaId}>
                  <span className="instagram-direct-person">
                    <Avatar size="sm" aria-hidden="true"><MessageCircle /></Avatar>
                    <span className="instagram-direct-preview">
                      <p>{c.nome}</p>
                      <p>{c.msgs[c.msgs.length - 1]?.texto}</p>
                    </span>
                  </span>
                </Button>
              </div>
            ))}
            {conversas.length === 0 ? <p className="instagram-direct-empty" role="status">{ig.carregando || atualizando ? "Carregando conversas…" : !ig.conexao ? "Instagram não conectado." : "Nenhuma conversa encontrada."}</p> : null}
          </aside>
          <section aria-label="Mensagens do Direct" className={`instagram-direct-message-pane lg:col-span-3 ${!ativaId && conversas.length > 0 ? "hidden lg:flex" : ""}`}>
            {ig.aviso || erro ? <div className="instagram-direct-alert"><Alert variant="destructive">{ig.aviso || erro}</Alert></div> : null}
            {ativa ? (
              <>
                <div className="instagram-direct-header">
                  <div className="lg:hidden"><Button variant="ghost" size="icon" onClick={() => setAtivaId("")} aria-label="Voltar às conversas" title="Voltar às conversas"><ArrowLeft /></Button></div>
                  <Avatar size="sm" aria-hidden="true"><MessageCircle /></Avatar>
                  <div><p>{ativa.nome}</p><p>{ativa.usuario}</p></div>
                </div>
                <div className="instagram-direct-messages">
                  {ativa.msgs.map((m, i) => (
                    <div key={i} className={`instagram-direct-message ${m.de !== "cliente" ? "instagram-direct-message--outgoing" : ""}`}>
                      <div className="instagram-direct-bubble">
                        {m.de === "ia" ? <p><Bot aria-hidden="true" /> Assistente IA</p> : null}
                        <p>{m.texto}</p><p className="instagram-direct-time">{m.hora}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <form className="instagram-direct-compose" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
                  <div className="instagram-direct-field"><label htmlFor="msg-direct">Mensagem</label><Input id="msg-direct" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escreva uma resposta" /></div>
                  <Button type="submit" size="icon" disabled={!texto.trim() || !ig.conexao} aria-label="Enviar mensagem" title="Enviar mensagem"><Send /></Button>
                </form>
              </>
            ) : <div className="instagram-direct-empty">{ig.carregando || atualizando ? "Carregando mensagens…" : ig.conexao ? "Selecione uma conversa" : "Instagram não conectado."}</div>}
          </section>
        </div>
      </div>
    </DashboardShell>
  );
}
