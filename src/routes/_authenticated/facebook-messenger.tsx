import { useEffect, useRef, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Bot, Send, MessageCircle, ArrowLeft, Pin, PinOff, Settings2, Trash2, CircleCheck } from "lucide-react";
import { DashboardShell } from "@/components/dashboard/shell";
import { Alert, Avatar, Button, Input } from "@/design-system/the-cozy-codex-533835";
import { useFacebook, SeletorContaFacebook } from "@/lib/facebook-conexao";
import { listarDirectFacebook, enviarDirectFacebook } from "@/lib/facebook.functions";
import { configuracaoIaDirect, alternarIaContatoDirect, reiniciarAtendimentoDirect, encerrarAtendimentoDirect } from "@/lib/facebook-direct.functions";
import type { FiltroDirect } from "@/lib/instagram-direct-regras";
import { abrirFacebookPendente as abrirDirectPendente, EVENTO_ABRIR_FACEBOOK as EVENTO_ABRIR_DIRECT } from "@/lib/facebook-abrir";
import { INTERVALO_DIRECT_MS } from "@/lib/instagram-direct-erros";
import { mensagensVisiveisDirect, lerExclusoesDirect, marcadorConversaDirect, type ExclusoesDirect } from "@/lib/instagram-direct-exclusao";
import { chaveLeiturasDirect, marcarConversaDirectLida } from "@/lib/instagram-direct-leitura";
import { PerfilContatoDirect } from "@/components/facebook/perfil-contato";
import { FacebookNavegacao } from "@/components/facebook/facebook-navegacao";
import { RedesSociaisFaixa } from "@/components/whatsapp/whatsapp-navegacao";
import { useIsMobile } from "@/hooks/use-mobile";
import "@/components/facebook-messenger.css";
import { MenuMensagem } from "@/components/mensagens/menu-mensagem";

export const Route = createFileRoute("/_authenticated/facebook-messenger")({
  head: () => ({ meta: [
    { title: "Messenger do Facebook — Omniasyn" },
    { name: "description", content: "Conversas do Facebook com busca, filtros, atendimento automático e perfil do contato." },
    { property: "og:title", content: "Messenger do Facebook — Omniasyn" },
    { property: "og:description", content: "Atendimento no Facebook com IA e perfil dos contatos na Omniasyn." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }), component: DirectPage,
});

type Conversa = Awaited<ReturnType<typeof listarDirectFacebook>>[number];

function DirectPage() {
  const ig = useFacebook();
  const mobile = useIsMobile();
  const queryClient = useQueryClient();
  const listar = useServerFn(listarDirectFacebook), enviarFn = useServerFn(enviarDirectFacebook);
  const configFn = useServerFn(configuracaoIaDirect), alternarFn = useServerFn(alternarIaContatoDirect);
  const reiniciarFn = useServerFn(reiniciarAtendimentoDirect);
  const encerrarFn = useServerFn(encerrarAtendimentoDirect);
  const [ativaId, setAtivaId] = useState("");
  const [texto, setTexto] = useState("");
  const [busca, setBusca] = useState("");
  const [buscaAplicada, setBuscaAplicada] = useState("");
  const [filtro, setFiltro] = useState<FiltroDirect>("todos");
  const [fixadas, setFixadas] = useState<string[]>([]);
  const [menu, setMenu] = useState<string | null>(null);
  const [perfil, setPerfil] = useState<Conversa | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [alterando, setAlterando] = useState(false);
  const [exclusoes, setExclusoes] = useState<{ chave: string | null; itens: ExclusoesDirect }>({ chave: null, itens: {} });
  const [excluirId, setExcluirId] = useState<string | null>(null);
  const confirmarExclusao = useRef<HTMLDialogElement>(null);
  const [encerrarId, setEncerrarId] = useState<string | null>(null);
  const [encerrando, setEncerrando] = useState(false);
  const confirmarEncerramento = useRef<HTMLDialogElement>(null);
  const mensagens = useRef<HTMLDivElement>(null);
  const config = useQuery({ queryKey: ["facebook-direct-config", ig.conexao?.fbId], enabled: Boolean(ig.conexao), staleTime: 60_000, refetchInterval: 60_000,
    queryFn: () => { if (!ig.conexao) throw new Error("Facebook não conectado."); return configFn({ data: ig.conexao }); },
  });
  const consulta = useQuery({ queryKey: ["facebook-direct", ig.conexao?.fbId, filtro, buscaAplicada], enabled: Boolean(ig.conexao), refetchInterval: (q) => q.state.error ? 30_000 : INTERVALO_DIRECT_MS, staleTime: INTERVALO_DIRECT_MS, placeholderData: keepPreviousData,
    queryFn: () => { if (!ig.conexao) return []; return listar({ data: { ...ig.conexao, filtro, busca: buscaAplicada } }); },
  });
  // Só mostra o aviso depois de verificar a conexão, para não piscar a tela errada.
  const semConta = !ig.verificando && !ig.conexao;
  const chaveExclusoes = config.data?.usuarioId && ig.conexao ? `omniasyn:facebook-excluidas:${config.data.usuarioId}:${ig.conexao.fbId}` : null;
  const exclusoesAtuais = exclusoes.chave === chaveExclusoes ? exclusoes.itens : {};
  const conversas = (consulta.data ?? []).flatMap((c) => { const msgs = mensagensVisiveisDirect(c, exclusoesAtuais); return msgs ? [{ ...c, msgs }] : []; }).sort((a, b) => Number(fixadas.includes(b.id)) - Number(fixadas.includes(a.id)));
  const ativa = conversas.find((c) => c.id === ativaId);
  const chaveFixadas = config.data?.usuarioId && ig.conexao ? `omniasyn:facebook-fixadas:${config.data.usuarioId}:${ig.conexao.fbId}` : null;
  const chaveLeituras = config.data?.usuarioId && ig.conexao ? chaveLeiturasDirect(config.data.usuarioId, `facebook:${ig.conexao.fbId}`) : null;
  const falhaConversa = ativa?.erroIa;
  const erroDirect = ig.aviso || (consulta.error instanceof Error ? consulta.error.message : null) || (config.error instanceof Error ? config.error.message : null) || config.data?.aviso || falhaConversa;
  const ultimoAviso = useRef<string | null>(null);
  useEffect(() => {
    const aviso = erroDirect ?? null;
    if (aviso && aviso !== ultimoAviso.current) toast.error(aviso);
    ultimoAviso.current = aviso;
  }, [erroDirect]);
  useEffect(() => { const t = setTimeout(() => setBuscaAplicada(busca), 250); return () => clearTimeout(t); }, [busca]);
  useEffect(() => {
    setFixadas([]);
    if (!chaveFixadas) return;
    try { const r: unknown = JSON.parse(localStorage.getItem(chaveFixadas) ?? "[]"); if (Array.isArray(r)) setFixadas(r.filter((id): id is string => typeof id === "string")); } catch { /* Preferência local opcional. */ }
  }, [chaveFixadas]);
  useEffect(() => {
    setExclusoes({ chave: chaveExclusoes, itens: {} });
    if (!chaveExclusoes) return;
    try { setExclusoes({ chave: chaveExclusoes, itens: lerExclusoesDirect(localStorage.getItem(chaveExclusoes)) }); }
    catch { /* Preferência local indisponível; nenhuma conversa é ocultada. */ }
  }, [chaveExclusoes]);
  useEffect(() => {
    setExcluirId(null);
  }, [chaveExclusoes]);
  useEffect(() => {
    if (excluirId && !confirmarExclusao.current?.open) confirmarExclusao.current?.showModal();
    if (!excluirId) confirmarExclusao.current?.close();
    if (encerrarId && !confirmarEncerramento.current?.open) confirmarEncerramento.current?.showModal();
    if (!encerrarId) confirmarEncerramento.current?.close();
  }, [excluirId, encerrarId]);
  useEffect(() => { setAtivaId(""); setPerfil(null); setTexto(""); }, [ig.conexao?.fbId]);
  useEffect(() => {
    if (ativa && chaveLeituras) marcarConversaDirectLida(chaveLeituras, ativa);
  }, [ativa, chaveLeituras]);
  useEffect(() => { if (ativaId && consulta.data && !consulta.data.some((c) => c.id === ativaId)) setAtivaId(""); }, [consulta.data, ativaId]);
  useEffect(() => {
    // Abre a conversa pedida pelo aviso "Aguardando atendente".
    const abrir = () => {
      if (abrirDirectPendente.fbId && ig.conexao?.fbId !== abrirDirectPendente.fbId) { ig.selecionar(abrirDirectPendente.fbId); return; }
      const alvo = abrirDirectPendente.psid;
      if (!alvo) return;
      if (filtro !== "todos" || buscaAplicada) { setFiltro("todos"); setBusca(""); setBuscaAplicada(""); return; }
      const conversa = consulta.data?.find((c) => c.clienteId === alvo);
      if (conversa) { abrirDirectPendente.psid = null; abrirDirectPendente.fbId = null; setAtivaId(conversa.id); }
    };
    abrir();
    window.addEventListener(EVENTO_ABRIR_DIRECT, abrir);
    return () => window.removeEventListener(EVENTO_ABRIR_DIRECT, abrir);
  }, [consulta.data, filtro, buscaAplicada, ig.conexao?.fbId]);
  useEffect(() => { const el = mensagens.current; if (el) el.scrollTop = el.scrollHeight; }, [ativaId, ativa?.msgs.length]);
  useEffect(() => {
    if (!menu) return;
    const fechar = () => setMenu(null);
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") fechar(); };
    document.addEventListener("click", fechar); document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("click", fechar); document.removeEventListener("keydown", tecla); };
  }, [menu]);

  function fixar(id: string) {
    const novas = fixadas.includes(id) ? fixadas.filter((x) => x !== id) : [...fixadas, id];
    setFixadas(novas); setMenu(null);
    if (chaveFixadas) try { localStorage.setItem(chaveFixadas, JSON.stringify(novas)); } catch { toast.error("Não foi possível guardar a fixação neste navegador."); }
  }
  function excluirConversa() {
    const conversa = consulta.data?.find((c) => c.id === excluirId);
    if (!conversa || !chaveExclusoes) { setExcluirId(null); return; }
    const marcador = marcadorConversaDirect(conversa);
    if (!marcador) { toast.error("Aguarde o carregamento das mensagens para excluir esta conversa."); return; }
    if (chaveLeituras) marcarConversaDirectLida(chaveLeituras, conversa);
    const novas = { ...exclusoesAtuais, [conversa.id]: marcador };
    try { localStorage.setItem(chaveExclusoes, JSON.stringify(novas)); }
    catch { toast.error("Não foi possível guardar a exclusão neste navegador. Tente novamente."); return; }
    setExclusoes({ chave: chaveExclusoes, itens: novas });
    setAtivaId(""); setTexto(""); setPerfil(null); setMenu(null); setExcluirId(null);
    toast.success("Conversa excluída da lista neste navegador.");
    // Recomeça o atendimento: a próxima mensagem do contato volta a ser respondida pela IA.
    if (conversa.clienteId && ig.conexao) reiniciarFn({ data: { ...ig.conexao, psid: conversa.clienteId } })
      .then(() => Promise.all([queryClient.invalidateQueries({ queryKey: ["facebook-direct"] }), queryClient.invalidateQueries({ queryKey: ["facebook-fila"] })]))
      .catch(() => toast.error("A conversa foi excluída, mas não foi possível religar a IA para este contato."));
  }
  async function atualizarConversas() { await queryClient.invalidateQueries({ queryKey: ["facebook-direct"] }); }
  async function alterarAtendimento(manual: boolean) {
    if (!ativa?.clienteId || !ig.conexao) return;
    setAlterando(true);
    try { await alternarFn({ data: { ...ig.conexao, psid: ativa.clienteId, manual } }); await atualizarConversas(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível alterar a IA."); }
    finally { setAlterando(false); }
  }
  async function encerrarAtendimento() {
    const conversa = consulta.data?.find((c) => c.id === encerrarId);
    if (!conversa?.clienteId || !ig.conexao || encerrando) { setEncerrarId(null); return; }
    setEncerrando(true);
    try {
      const r = await encerrarFn({ data: { ...ig.conexao, psid: conversa.clienteId } });
      if (r.avisado) toast.success("Atendimento encerrado e cliente avisado.");
      else toast.warning("Atendimento encerrado, mas o Facebook não aceitou o aviso ao cliente.");
      await Promise.all([atualizarConversas(), queryClient.invalidateQueries({ queryKey: ["facebook-fila"] })]);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível encerrar o atendimento."); }
    finally { setEncerrando(false); setEncerrarId(null); }
  }
  async function enviar() {
    const t = texto.trim();
    if (!t || !ativa?.clienteId || !ig.conexao || enviando) return;
    setEnviando(true);
    try {
      // Assumir antes de enviar evita uma resposta simultânea da IA.
      if (config.data?.automatico && !ativa.manual) await alternarFn({ data: { ...ig.conexao, psid: ativa.clienteId, manual: true } });
      await enviarFn({ data: { ...ig.conexao, recipientId: ativa.clienteId, texto: t } });
      setTexto(""); await atualizarConversas();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao enviar."); }
    finally { setEnviando(false); }
  }

  return <DashboardShell><div className={`facebook-direct-page ${mobile ? "is-mobile" : ""}`}>
    <RedesSociaisFaixa navegacao={<FacebookNavegacao />}>
    <div className="redes-sociais-identidade"><h1 className="facebook-direct-title"><MessageCircle aria-hidden="true" />Messenger</h1>
      <Link to="/facebook-configuracoes" preload="intent" className="ds-button ds-button--sm ds-button--outline"><Settings2 aria-hidden="true" />Configurar IA</Link>
      <SeletorContaFacebook ig={ig} />
    </div>
    </RedesSociaisFaixa>
    {erroDirect ? <Alert variant="destructive" role="alert">{erroDirect}</Alert> : null}
    {semConta ? <div className="facebook-direct-empty" role="status"><p>Conecte seu Facebook primeiro para ver e responder as conversas do Messenger.</p><Link to="/facebook-configuracoes" className="ds-button ds-button--md ds-button--primary">Conectar Facebook</Link></div> : <div className="facebook-direct-chat">
      <aside aria-label="Conversas do Facebook" className={`facebook-direct-list ${ativaId ? "is-hidden" : ""}`}>
        <div className="facebook-direct-list-controls">
          <div className="facebook-direct-filters" role="group" aria-label="Filtro de conversas">{(["todos", "ia", "pendente"] as const).map((f) => <Button key={f} size="sm" variant="outline" aria-pressed={filtro === f} onClick={() => { setFiltro(f); setMenu(null); }}>{f === "todos" ? "Todos" : f === "ia" ? "IA" : "Responder"}</Button>)}</div>
          <div><label htmlFor="buscar-direct">Buscar por nome</label><Input id="buscar-direct" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome do contato" /></div>
        </div>
        <div className="facebook-direct-contact-list">{conversas.map((c) => <div key={c.id} className="facebook-direct-list-item" onContextMenu={(e) => { e.preventDefault(); setMenu(c.id); }}>
          <Button className="facebook-direct-contact-button" size="lg" variant={c.id === ativaId ? "secondary" : "ghost"} onClick={() => { setAtivaId(c.id); setMenu(null); setTexto(""); }} aria-pressed={c.id === ativaId} onKeyDown={(e) => { if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) { e.preventDefault(); setMenu(c.id); } }}>
            <span className="facebook-direct-preview"><span className="facebook-direct-contact-name">{fixadas.includes(c.id) ? <Pin aria-label="Conversa fixada" /> : null}{c.usuario || c.nome}</span><span className="facebook-direct-contact-preview">{c.msgs.at(-1)?.texto ?? c.usuario}</span><span className="facebook-direct-contact-meta"><time>{c.msgs.at(-1)?.hora}</time></span></span>
          </Button>
          {menu === c.id ? <div role="menu" className="facebook-direct-context-menu"><Button className="w-full" variant="secondary" size="sm" role="menuitem" onClick={() => fixar(c.id)}>{fixadas.includes(c.id) ? <PinOff /> : <Pin />}{fixadas.includes(c.id) ? "Desafixar conversa" : "Fixar conversa"}</Button></div> : null}
        </div>)}
          {!conversas.length ? <p className="facebook-direct-empty" role="status">{ig.carregando || (ig.conexao && consulta.isPending) ? "Carregando conversas…" : !ig.conexao ? "Facebook não conectado." : "Nenhuma conversa encontrada."}</p> : null}
        </div>
      </aside>
      <section aria-label="Mensagens do Messenger" className={`facebook-direct-message-pane ${!ativaId ? "is-hidden" : ""}`}>
        {ativa ? <>
          <header className="facebook-direct-header">
            {mobile ? <Button variant="ghost" size="icon" onClick={() => setAtivaId("")} aria-label="Voltar às conversas" title="Voltar às conversas"><ArrowLeft /></Button> : null}
            <Button variant="ghost" size="lg" disabled={!ativa.clienteId} onClick={() => setPerfil(ativa)} title="Ver perfil do contato" aria-label={`Ver perfil de ${ativa.nome}`}><span className="facebook-direct-header-person"><Avatar size="sm">{ativa.nome.slice(0, 2).toUpperCase()}</Avatar><span><strong>{ativa.usuario || ativa.nome}</strong></span></span></Button>
            <div className="facebook-direct-header-actions"><Button size="sm" variant={ativa.iaAtiva ? "destructive" : "primary"} disabled={alterando || enviando || !ativa.clienteId || !config.data?.automatico} onClick={() => alterarAtendimento(ativa.iaAtiva)} aria-label={ativa.iaAtiva ? "Desativar atendimento por IA" : "Ativar atendimento por IA"} title={!config.data?.automatico ? "Ative o atendimento automático e selecione uma IA em Configurações." : ativa.iaAtiva ? "Desativar atendimento por IA nesta conversa" : "Ativar atendimento por IA nesta conversa"}><Bot aria-hidden="true" />{alterando ? "Aguarde…" : ativa.iaAtiva ? "IA: OFF" : "IA: ON"}</Button><Button size={mobile ? "icon" : "sm"} variant="outline" disabled={encerrando || enviando || alterando || !ativa.clienteId} aria-label="Encerrar atendimento" title="Encerrar atendimento" onClick={() => setEncerrarId(ativa.id)}><CircleCheck aria-hidden="true" />{mobile ? null : encerrando ? "Aguarde…" : "Finalizar"}</Button><Button size="icon" variant="destructive" disabled={enviando || alterando || !chaveExclusoes} aria-label="Excluir conversa" title="Excluir conversa" onClick={() => setExcluirId(ativa.id)}><Trash2 aria-hidden="true" /></Button></div>
          </header>
          {!ativa.iaAtiva ? <Alert variant="warning" role="status">{!config.data?.automatico ? "O atendimento automático está desligado. Ative e selecione uma IA em Configurações." : ativa.finalizada ? "Este atendimento foi finalizado. Ative a IA nesta conversa para retomar." : "A IA está pausada nesta conversa por atendimento humano. Ative a IA para retomar as respostas."}</Alert> : null}
          <div ref={mensagens} className="facebook-direct-messages">{ativa.msgs.map((m, i) => <div key={m.id || i} className={`facebook-direct-message ${m.de !== "cliente" ? "facebook-direct-message--outgoing" : ""}`}><div className="facebook-direct-bubble group relative"><MenuMensagem texto={m.texto} />{m.de === "ia" ? <p><Bot aria-hidden="true" /> Assistente IA</p> : null}<p>{m.texto}</p><p className="facebook-direct-time">{m.hora}</p></div></div>)}</div>
        </> : <div className="facebook-direct-empty">{ig.conexao ? "Selecione uma conversa" : "Facebook não conectado."}</div>}
        <form className="facebook-direct-compose" onSubmit={(e) => { e.preventDefault(); enviar(); }}><div className="facebook-direct-field"><label htmlFor="msg-direct">Mensagem</label><Input id="msg-direct" value={texto} maxLength={1000} onChange={(e) => setTexto(e.target.value)} placeholder="Escreva uma resposta" disabled={!ativa?.clienteId || !ig.conexao || enviando} /></div><Button type="submit" size="icon" disabled={!texto.trim() || !ig.conexao || !ativa?.clienteId || enviando} aria-label="Enviar mensagem" title="Enviar mensagem"><Send /></Button></form>
      </section>
    </div>}
    <PerfilContatoDirect contato={perfil} conexao={ig.conexao} fechar={() => setPerfil(null)} />
    <dialog ref={confirmarExclusao} className="facebook-direct-dialog is-bottom" aria-labelledby="excluir-direct-titulo" aria-describedby="excluir-direct-descricao" onCancel={() => setExcluirId(null)} onClose={() => setExcluirId(null)}>
      <div className="facebook-direct-dialog-heading"><h2 id="excluir-direct-titulo">Excluir conversa?</h2></div>
      <div className="facebook-contact-content">
        <p id="excluir-direct-descricao">A conversa será removida da lista neste navegador, sem apagar as mensagens no Facebook nem alterar a IA. Se a pessoa mandar uma nova mensagem, a conversa volta sem o histórico anterior.</p>
        <div className="facebook-direct-header-actions"><Button variant="outline" onClick={() => setExcluirId(null)} autoFocus>Cancelar</Button><Button variant="destructive" onClick={excluirConversa}><Trash2 aria-hidden="true" />Excluir conversa</Button></div>
      </div>
    </dialog>
    <dialog ref={confirmarEncerramento} className="facebook-direct-dialog is-bottom" aria-labelledby="encerrar-direct-titulo" aria-describedby="encerrar-direct-descricao" onCancel={() => setEncerrarId(null)} onClose={() => setEncerrarId(null)}>
      <div className="facebook-direct-dialog-heading"><h2 id="encerrar-direct-titulo">Encerrar este atendimento?</h2></div>
      <div className="facebook-contact-content">
        <p id="encerrar-direct-descricao">O cliente receberá uma mensagem informando que o atendimento foi encerrado, com o nome do atendente e a área. Se ele escrever de novo, a IA volta a atender.</p>
        <div className="facebook-direct-header-actions"><Button variant="outline" onClick={() => setEncerrarId(null)} disabled={encerrando} autoFocus>Cancelar</Button><Button variant="primary" onClick={encerrarAtendimento} disabled={encerrando}><CircleCheck aria-hidden="true" />{encerrando ? "Encerrando…" : "Encerrar"}</Button></div>
      </div>
    </dialog>
  </div></DashboardShell>;
}
