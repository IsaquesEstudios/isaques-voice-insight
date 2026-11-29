import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { Bot, Send, MessageCircle, ArrowLeft, Pin, PinOff, Settings2, X } from "lucide-react";
import { DashboardShell } from "@/components/dashboard/shell";
import { Alert, Avatar, Button, Input, Select, Switch } from "@/design-system/the-cozy-codex-533835";
import { useInstagram } from "@/lib/instagram-conexao";
import { listarDirectInstagram, enviarDirectInstagram } from "@/lib/instagram.functions";
import { configuracaoIaDirect, salvarIaDirect, alternarIaContatoDirect } from "@/lib/instagram-direct.functions";
import type { FiltroDirect } from "@/lib/instagram-direct-regras";
import { PerfilContatoDirect } from "@/components/instagram/perfil-contato";
import { InstagramNavegacao } from "@/components/instagram/instagram-navegacao";
import { RedesSociaisFaixa } from "@/components/whatsapp/whatsapp-navegacao";
import { useIsMobile } from "@/hooks/use-mobile";
import "@/components/instagram-direct.css";

export const Route = createFileRoute("/_authenticated/instagram-direct")({
  head: () => ({ meta: [
    { title: "Direct — Omniasyn" },
    { name: "description", content: "Conversas do Instagram com busca, filtros, atendimento automático e perfil do contato." },
    { property: "og:title", content: "Direct — Omniasyn" },
    { property: "og:description", content: "Atendimento no Instagram com IA e perfil dos contatos na Omniasyn." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }), component: DirectPage,
});

type Conversa = Awaited<ReturnType<typeof listarDirectInstagram>>[number];

function DirectPage() {
  const ig = useInstagram();
  const mobile = useIsMobile();
  const queryClient = useQueryClient();
  const listar = useServerFn(listarDirectInstagram), enviarFn = useServerFn(enviarDirectInstagram);
  const configFn = useServerFn(configuracaoIaDirect), salvarFn = useServerFn(salvarIaDirect), alternarFn = useServerFn(alternarIaContatoDirect);
  const [ativaId, setAtivaId] = useState("");
  const [texto, setTexto] = useState("");
  const [busca, setBusca] = useState("");
  const [buscaAplicada, setBuscaAplicada] = useState("");
  const [filtro, setFiltro] = useState<FiltroDirect>("todos");
  const [fixadas, setFixadas] = useState<string[]>([]);
  const [menu, setMenu] = useState<string | null>(null);
  const [perfil, setPerfil] = useState<Conversa | null>(null);
  const [configAberta, setConfigAberta] = useState(false);
  const [automatico, setAutomatico] = useState(false);
  const [agente, setAgente] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [alterando, setAlterando] = useState(false);
  const settingsDialog = useRef<HTMLDialogElement>(null), mensagens = useRef<HTMLDivElement>(null);
  const config = useQuery({ queryKey: ["instagram-direct-config", ig.conexao?.igId], enabled: Boolean(ig.conexao),
    queryFn: () => { if (!ig.conexao) throw new Error("Instagram não conectado."); return configFn({ data: ig.conexao }); },
  });
  const consulta = useQuery({ queryKey: ["instagram-direct", ig.conexao?.igId, filtro, buscaAplicada], enabled: Boolean(ig.conexao), refetchInterval: 15000,
    queryFn: () => { if (!ig.conexao) return []; return listar({ data: { ...ig.conexao, filtro, busca: buscaAplicada } }); },
  });
  const conversas = (consulta.data ?? []).slice().sort((a, b) => Number(fixadas.includes(b.id)) - Number(fixadas.includes(a.id)));
  const ativa = conversas.find((c) => c.id === ativaId);
  const chaveFixadas = config.data?.usuarioId && ig.conexao ? `omniasyn:instagram-fixadas:${config.data.usuarioId}:${ig.conexao.igId}` : null;
  useEffect(() => { const t = setTimeout(() => setBuscaAplicada(busca), 250); return () => clearTimeout(t); }, [busca]);
  useEffect(() => {
    setFixadas([]);
    if (!chaveFixadas) return;
    try { const r: unknown = JSON.parse(localStorage.getItem(chaveFixadas) ?? "[]"); if (Array.isArray(r)) setFixadas(r.filter((id): id is string => typeof id === "string")); } catch { /* Preferência local opcional. */ }
  }, [chaveFixadas]);
  useEffect(() => { setAtivaId(""); setPerfil(null); setTexto(""); }, [ig.conexao?.igId]);
  useEffect(() => { if (ativaId && consulta.data && !consulta.data.some((c) => c.id === ativaId)) setAtivaId(""); }, [consulta.data, ativaId]);
  useEffect(() => { const el = mensagens.current; if (el) el.scrollTop = el.scrollHeight; }, [ativaId, ativa?.msgs.length]);
  useEffect(() => {
    if (!menu) return;
    const fechar = () => setMenu(null);
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") fechar(); };
    document.addEventListener("click", fechar); document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("click", fechar); document.removeEventListener("keydown", tecla); };
  }, [menu]);
  useEffect(() => { if (configAberta) settingsDialog.current?.showModal(); else settingsDialog.current?.close(); }, [configAberta]);

  function fixar(id: string) {
    const novas = fixadas.includes(id) ? fixadas.filter((x) => x !== id) : [...fixadas, id];
    setFixadas(novas); setMenu(null);
    if (chaveFixadas) try { localStorage.setItem(chaveFixadas, JSON.stringify(novas)); } catch { toast.error("Não foi possível guardar a fixação neste navegador."); }
  }
  async function atualizarConversas() { await queryClient.invalidateQueries({ queryKey: ["instagram-direct"] }); }
  async function alterarAtendimento(manual: boolean) {
    if (!ativa?.clienteId || !ig.conexao) return;
    setAlterando(true);
    try { await alternarFn({ data: { ...ig.conexao, igsid: ativa.clienteId, manual } }); await atualizarConversas(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível alterar a IA."); }
    finally { setAlterando(false); }
  }
  async function salvarConfiguracao() {
    if (!ig.conexao) return;
    setSalvando(true);
    try {
      await salvarFn({ data: { ...ig.conexao, automatico, agentId: agente || null } });
      await Promise.all([config.refetch(), atualizarConversas()]);
      setConfigAberta(false); toast.success("Configuração de IA salva.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar a IA."); }
    finally { setSalvando(false); }
  }
  async function enviar() {
    const t = texto.trim();
    if (!t || !ativa?.clienteId || !ig.conexao || enviando) return;
    setEnviando(true);
    try {
      // Assumir antes de enviar evita uma resposta simultânea da IA.
      if (config.data?.automatico && !ativa.manual) await alternarFn({ data: { ...ig.conexao, igsid: ativa.clienteId, manual: true } });
      await enviarFn({ data: { ...ig.conexao, recipientId: ativa.clienteId, texto: t } });
      setTexto(""); await atualizarConversas();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao enviar."); }
    finally { setEnviando(false); }
  }

  return <DashboardShell><div className={`instagram-direct-page ${mobile ? "is-mobile" : ""}`}>
    <RedesSociaisFaixa navegacao={<InstagramNavegacao />}>
    <div className="redes-sociais-identidade"><h1 className="instagram-direct-title"><MessageCircle aria-hidden="true" />Direct</h1>
      <Button variant="outline" size="sm" disabled={!ig.conexao || config.isPending} onClick={() => { setAutomatico(config.data?.automatico ?? false); setAgente(config.data?.agentId ?? ""); setConfigAberta(true); }}><Settings2 aria-hidden="true" />Configurar IA</Button>
    </div>
    </RedesSociaisFaixa>
    <div className="instagram-direct-chat">
      <aside aria-label="Conversas do Instagram" className={`instagram-direct-list ${ativaId ? "is-hidden" : ""}`}>
        <div className="instagram-direct-list-controls">
          <div className="instagram-direct-filters" role="group" aria-label="Filtro de conversas">{(["todos", "ia", "pendente"] as const).map((f) => <Button key={f} size="sm" variant={filtro === f ? "primary" : "outline"} aria-pressed={filtro === f} onClick={() => { setFiltro(f); setMenu(null); }}>{f === "todos" ? "Todos" : f === "ia" ? "IA" : "Responder"}</Button>)}</div>
          <div><label htmlFor="buscar-direct">Buscar por nome</label><Input id="buscar-direct" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome ou @usuário" /></div>
        </div>
        <div className="instagram-direct-contact-list">{conversas.map((c) => <div key={c.id} className="instagram-direct-list-item" onContextMenu={(e) => { e.preventDefault(); setMenu(c.id); }}>
          <Button className="instagram-direct-contact-button" size="lg" variant={c.id === ativaId ? "secondary" : "ghost"} onClick={() => { setAtivaId(c.id); setMenu(null); setTexto(""); }} aria-pressed={c.id === ativaId} onKeyDown={(e) => { if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) { e.preventDefault(); setMenu(c.id); } }}>
            <span className="instagram-direct-preview"><span className="instagram-direct-contact-name">{fixadas.includes(c.id) ? <Pin aria-label="Conversa fixada" /> : null}{c.usuario || c.nome}</span><span className="instagram-direct-contact-preview">{c.msgs.at(-1)?.texto ?? c.usuario}</span><span className="instagram-direct-contact-meta"><time>{c.msgs.at(-1)?.hora}</time></span></span>
          </Button>
          {menu === c.id ? <div role="menu" className="instagram-direct-context-menu"><Button className="w-full" variant="secondary" size="sm" role="menuitem" onClick={() => fixar(c.id)}>{fixadas.includes(c.id) ? <PinOff /> : <Pin />}{fixadas.includes(c.id) ? "Desafixar conversa" : "Fixar conversa"}</Button></div> : null}
        </div>)}
          {!conversas.length ? <p className="instagram-direct-empty" role="status">{ig.carregando || (ig.conexao && consulta.isPending) ? "Carregando conversas…" : !ig.conexao ? "Instagram não conectado." : "Nenhuma conversa encontrada."}</p> : null}
        </div>
      </aside>
      <section aria-label="Mensagens do Direct" className={`instagram-direct-message-pane ${!ativaId ? "is-hidden" : ""}`}>
        {ig.aviso || consulta.isError ? <div className="instagram-direct-alert"><Alert variant="destructive">{ig.aviso || (consulta.error instanceof Error ? consulta.error.message : "Falha ao carregar o Direct.")}</Alert></div> : null}
        {ativa ? <>
          <header className="instagram-direct-header">
            {mobile ? <Button variant="ghost" size="icon" onClick={() => setAtivaId("")} aria-label="Voltar às conversas" title="Voltar às conversas"><ArrowLeft /></Button> : null}
            <Button variant="ghost" size="lg" disabled={!ativa.clienteId} onClick={() => setPerfil(ativa)} title="Ver perfil do contato" aria-label={`Ver perfil de ${ativa.nome}`}><span className="instagram-direct-header-person"><Avatar size="sm">{ativa.nome.slice(0, 2).toUpperCase()}</Avatar><span><strong>{ativa.usuario || ativa.nome}</strong></span></span></Button>
            {config.data?.automatico ? <div className="instagram-direct-header-actions"><label htmlFor="ia-contato-direct">IA automática</label><Switch id="ia-contato-direct" checked={!ativa.manual} disabled={alterando || enviando || !ativa.clienteId} onChange={(e) => alterarAtendimento(!e.target.checked)} /></div> : null}
          </header>
          <div ref={mensagens} className="instagram-direct-messages">{ativa.msgs.map((m, i) => <div key={m.id || i} className={`instagram-direct-message ${m.de !== "cliente" ? "instagram-direct-message--outgoing" : ""}`}><div className="instagram-direct-bubble">{m.de === "ia" ? <p><Bot aria-hidden="true" /> Assistente IA</p> : null}<p>{m.texto}</p><p className="instagram-direct-time">{m.hora}</p></div></div>)}</div>
        </> : <div className="instagram-direct-empty">{ig.conexao ? "Selecione uma conversa" : "Instagram não conectado."}</div>}
        <form className="instagram-direct-compose" onSubmit={(e) => { e.preventDefault(); enviar(); }}><div className="instagram-direct-field"><label htmlFor="msg-direct">Mensagem</label><Input id="msg-direct" value={texto} maxLength={1000} onChange={(e) => setTexto(e.target.value)} placeholder="Escreva uma resposta" disabled={!ativa?.clienteId || !ig.conexao || enviando} /></div><Button type="submit" size="icon" disabled={!texto.trim() || !ig.conexao || !ativa?.clienteId || enviando} aria-label="Enviar mensagem" title="Enviar mensagem"><Send /></Button></form>
      </section>
    </div>
    <dialog ref={settingsDialog} className="instagram-direct-dialog" aria-labelledby="config-ia-direct-titulo" onCancel={() => setConfigAberta(false)} onClose={() => setConfigAberta(false)}><div className="instagram-direct-dialog-heading"><h2 id="config-ia-direct-titulo">IA do Direct</h2><Button size="icon" variant="ghost" onClick={() => setConfigAberta(false)} aria-label="Fechar configuração" title="Fechar configuração"><X /></Button></div>
      <form className="instagram-direct-settings" onSubmit={(e) => { e.preventDefault(); salvarConfiguracao(); }}>
        {config.data?.aviso || config.isError ? <Alert variant="warning">{config.data?.aviso ?? "Não foi possível carregar a configuração da IA."}</Alert> : null}
        <div className="instagram-direct-settings-field"><label htmlFor="assistente-direct">Assistente</label><Select id="assistente-direct" value={agente} onChange={(e) => setAgente(e.target.value)} disabled={salvando}><option value="">Selecione um assistente</option>{config.data?.agentes.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></div>
        <label htmlFor="automatico-direct">Responder automaticamente<Switch id="automatico-direct" checked={automatico} disabled={salvando} onChange={(e) => setAutomatico(e.target.checked)} /></label>
        <Button type="submit" disabled={salvando || Boolean(config.data?.aviso) || config.isError || (automatico && !agente)}>{salvando ? "Salvando…" : "Salvar"}</Button>
      </form>
    </dialog>
    <PerfilContatoDirect contato={perfil} conexao={ig.conexao} fechar={() => setPerfil(null)} />
  </div></DashboardShell>;
}
