import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MoreVertical } from "lucide-react";
import { Alert, Badge, Button, Input, Switch, Textarea } from "@/design-system/the-cozy-codex-533835";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { criarGrupoWhatsapp, enviarConvitesGrupoWhatsapp, obterConviteGrupoWhatsapp } from "@/lib/whatsapp-grupos.functions";
import { listarConversasWhatsapp } from "@/lib/whatsapp.functions";
import { AVISO_ELEGIBILIDADE, LIMITES_GRUPO, telefoneConvite } from "@/lib/whatsapp-grupos";
import type { FiltroConversa } from "@/lib/whatsapp-conversa-regras";
import "./conversa-controles.css";
import "./criar-grupo-conversas.css";

type Pessoa = { telefone: string; nome: string };
type Resultado = { telefone: string; enviado: boolean; erro: string | null };

/** Os filtros atualizam a lista sem depender de uma conversa selecionada. */
export function FiltrosConversas({ numeroId, numeroNome, filtro, mudar }: {
  numeroId: string | null; numeroNome: string; filtro: FiltroConversa; mudar: (valor: FiltroConversa) => void;
}) {
  const queryClient = useQueryClient();
  return <div className="whatsapp-filtros" role="group" aria-label="Filtro de conversas">
    <CriarGrupoConversas numeroId={numeroId} numeroNome={numeroNome} />
    {(["todos", "ia", "pendente"] as const).map((valor) => <Button key={valor} size="sm" variant="outline" aria-pressed={filtro === valor} onClick={() => {
      mudar(valor);
      void queryClient.invalidateQueries({ queryKey: ["whatsapp-conversas"] });
      void queryClient.invalidateQueries({ queryKey: ["whatsapp-conversas-fixadas"] });
    }}>{valor === "todos" ? "Todos" : valor === "ia" ? "IA" : "Responder"}</Button>)}
  </div>;
}

/** Formulário compõe os controles da biblioteca; a conexão fica no contêiner. */
export function CriarGrupoFormulario({ numeroId, numeroNome, contatos, carregando, erroBusca, buscar, criar, convidar, obter, fechar }: {
  numeroId: string; numeroNome: string; contatos: Pessoa[]; carregando: boolean; erroBusca: string | null;
  buscar: (busca: string) => void;
  criar: (dados: { nome: string; descricao: string; aprovarEntrada: boolean }) => Promise<{ ok: true; grupoId: string | null } | { ok: false; erro: string }>;
  convidar: (grupoId: string, pessoas: string[]) => Promise<{ link: string; resultados: Resultado[] }>;
  obter: (grupoId: string) => Promise<{ ok: true; link: string } | { ok: false; erro: string }>;
  fechar: () => void;
}) {
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [aprovar, setAprovar] = useState(false);
  const [adicionar, setAdicionar] = useState(false);
  const [busca, setBusca] = useState("");
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [grupoId, setGrupoId] = useState<string | null>(null);
  const [solicitado, setSolicitado] = useState(false);
  const [link, setLink] = useState("");
  const [resultados, setResultados] = useState<Resultado[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const ocupado = useMutation({
    mutationFn: async () => {
      setErro(null);
      let id = grupoId;
      if (!solicitado) {
        const r = await criar({ nome: nome.trim(), descricao: descricao.trim(), aprovarEntrada: aprovar });
        if (!r.ok) throw new Error(r.erro);
        setSolicitado(true);
        setGrupoId(r.grupoId);
        id = r.grupoId;
      }
      if (!id) throw new Error("A criação foi solicitada. Confira a página Grupos em instantes; não crie novamente.");
      // Obter o link nunca recria o grupo; envio só acontece uma vez nesta criação.
      if (pessoas.length && !link) {
        const r = await convidar(id, pessoas.map((p) => p.telefone));
        setLink(r.link);
        setResultados(r.resultados);
      } else {
        const r = await obter(id);
        if (!r.ok) throw new Error(r.erro);
        setLink(r.link);
      }
    },
    onError: (e) => setErro(e instanceof Error ? e.message : "Não foi possível concluir. Tente novamente."),
  });
  const incluir = (pessoa: Pessoa) => {
    try {
      const telefone = telefoneConvite(pessoa.telefone);
      if (pessoas.some((p) => p.telefone === telefone)) return;
      if (pessoas.length >= LIMITES_GRUPO.participantes) throw new Error("Selecione no máximo 8 pessoas.");
      setPessoas((atual) => [...atual, { ...pessoa, telefone }]);
      setErro(null);
    } catch (e) { setErro(e instanceof Error ? e.message : "Número inválido."); }
  };
  const copia = useMutation({
    mutationFn: () => navigator.clipboard.writeText(link),
    onSuccess: () => setCopiado(true),
    onError: () => setErro("Não foi possível copiar automaticamente. Selecione e copie o link abaixo."),
  });
  return <div className="grupo-conversas-form">
    <p>Número de origem: <strong>{numeroNome}</strong></p>
    <Alert variant="warning">{AVISO_ELEGIBILIDADE} Ser provedor de tecnologia não garante a liberação de grupos para cada número.</Alert>
    {!solicitado ? <>
      <div className="grupo-conversas-campo"><label htmlFor="grupo-conversas-nome">Nome do grupo</label><Input id="grupo-conversas-nome" value={nome} maxLength={LIMITES_GRUPO.nome} onChange={(e) => setNome(e.target.value)} disabled={ocupado.isPending} /></div>
      <div className="grupo-conversas-campo"><label htmlFor="grupo-conversas-descricao">Descrição (opcional)</label><Textarea id="grupo-conversas-descricao" rows={3} value={descricao} maxLength={LIMITES_GRUPO.descricao} onChange={(e) => setDescricao(e.target.value)} disabled={ocupado.isPending} /></div>
      <div className="grupo-conversas-linha"><label htmlFor="grupo-conversas-aprovar">Aprovar entrada de pessoas</label><Switch id="grupo-conversas-aprovar" checked={aprovar} onChange={(e) => setAprovar(e.target.checked)} disabled={ocupado.isPending} /></div>
      <div className="grupo-conversas-linha"><Button variant="outline" onClick={() => setAdicionar(!adicionar)} disabled={ocupado.isPending} aria-expanded={adicionar}>Adicionar pessoas</Button><Badge>{pessoas.length}/8 pessoas</Badge></div>
      <p>As pessoas recebem um convite e escolhem entrar. O envio por texto exige uma mensagem recebida nas últimas 24h; fora disso, use um template aprovado.</p>
      {adicionar ? <div className="grupo-conversas-campo">
        <label htmlFor="grupo-conversas-busca">Buscar pessoa por nome ou número</label>
        <Input id="grupo-conversas-busca" value={busca} onChange={(e) => { setBusca(e.target.value); buscar(e.target.value); }} disabled={ocupado.isPending} />
        {/^[+\d\s().-]+$/.test(busca) && busca.replace(/\D/g, "").length >= 8 ? <Button variant="outline" onClick={() => incluir({ telefone: busca, nome: busca })} disabled={ocupado.isPending}>Adicionar número digitado</Button> : null}
        {erroBusca ? <Alert variant="destructive">{erroBusca}</Alert> : carregando ? <p role="status">Buscando pessoas…</p> : <div className="grupo-conversas-pessoas">
          {contatos.map((p) => <Button key={p.telefone} variant="outline" size="sm" disabled={ocupado.isPending || pessoas.some((x) => x.telefone === p.telefone)} onClick={() => incluir(p)}>{p.nome} — {p.telefone}</Button>)}
          {!contatos.length ? <p>Nenhuma pessoa encontrada nas conversas deste número.</p> : null}
        </div>}
      </div> : null}
      <div className="grupo-conversas-pessoas">{pessoas.map((p) => <div className="grupo-conversas-linha" key={p.telefone}><Badge>{p.nome} — {p.telefone}</Badge><Button size="sm" variant="ghost" aria-label={`Remover ${p.nome}`} onClick={() => setPessoas((atual) => atual.filter((x) => x.telefone !== p.telefone))} disabled={ocupado.isPending}>Remover</Button></div>)}</div>
    </> : <Alert variant="success">Criação solicitada à Meta. {grupoId ? "O grupo não será recriado ao obter o convite." : "Confira a página Grupos em instantes."}</Alert>}
    {link ? <div className="grupo-conversas-campo"><label htmlFor="grupo-conversas-link">Link de convite</label><Input id="grupo-conversas-link" readOnly value={link} /><Button variant="outline" onClick={() => copia.mutate()}>{copiado ? "Convite copiado" : "Copiar convite"}</Button></div> : null}
    {resultados.length ? <div role="status" className="grupo-conversas-campo">{resultados.map((r) => <p key={r.telefone}>{r.telefone}: {r.enviado ? "convite enviado" : "convite não enviado"}{r.erro ? ` — ${r.erro}` : ""}</p>)}</div> : null}
    {erro ? <Alert variant="destructive" role="alert">{erro}</Alert> : null}
    <div className="grupo-conversas-acoes"><Button variant="outline" onClick={fechar} disabled={ocupado.isPending}>{solicitado ? "Fechar" : "Cancelar"}</Button>{!link && (!solicitado || grupoId) ? <Button disabled={!numeroId || !nome.trim() || ocupado.isPending} onClick={() => ocupado.mutate()}>{ocupado.isPending ? "Aguarde…" : solicitado ? "Obter convite" : pessoas.length ? "Criar grupo e enviar convites" : "Criar grupo"}</Button> : null}</div>
  </div>;
}

export function CriarGrupoConversas({ numeroId, numeroNome }: { numeroId: string | null; numeroNome: string }) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const [buscaAtiva, setBuscaAtiva] = useState("");
  const queryClient = useQueryClient();
  const listar = useServerFn(listarConversasWhatsapp);
  const criarFn = useServerFn(criarGrupoWhatsapp);
  const convidarFn = useServerFn(enviarConvitesGrupoWhatsapp);
  const obterFn = useServerFn(obterConviteGrupoWhatsapp);
  useEffect(() => { const t = setTimeout(() => setBuscaAtiva(busca.trim()), 300); return () => clearTimeout(t); }, [busca]);
  const contatos = useQuery({
    queryKey: ["whatsapp-grupo-pessoas", numeroId, buscaAtiva],
    queryFn: () => listar({ data: { numero: numeroId, busca: buscaAtiva || null, filtro: "todos" } }),
    enabled: aberto && Boolean(numeroId),
  });
  const pessoas = [...new Map((contatos.data?.itens ?? []).map((c) => [c.contato_wa_id, { telefone: c.contato_wa_id, nome: c.contato_nome || c.contato_wa_id }])).values()];
  return <>
    <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Opções das conversas" title="Opções das conversas"><MoreVertical className="grupo-conversas-icone" /></Button></DropdownMenuTrigger><DropdownMenuContent align="start"><DropdownMenuItem disabled={!numeroId} onSelect={() => { setBusca(""); setBuscaAtiva(""); setAberto(true); }}>Criar grupo</DropdownMenuItem></DropdownMenuContent></DropdownMenu>
    <Dialog open={aberto} onOpenChange={(valor) => { if (!valor) setAberto(false); }}><DialogContent className="grupo-conversas-dialog"><DialogHeader><DialogTitle>Criar grupo no WhatsApp</DialogTitle><DialogDescription>Defina o grupo e escolha quem receberá o convite.</DialogDescription></DialogHeader>{aberto && numeroId ? <CriarGrupoFormulario key={numeroId} numeroId={numeroId} numeroNome={numeroNome} contatos={pessoas} carregando={contatos.isFetching} erroBusca={contatos.error ? "Não foi possível buscar as pessoas. Tente novamente." : null} buscar={setBusca} fechar={() => setAberto(false)} criar={async (d) => {
      const r = await criarFn({ data: { phoneNumberId: numeroId, ...d } });
      if (r.ok) void queryClient.invalidateQueries({ queryKey: ["whatsapp-grupos", numeroId] });
      return r;
    }} obter={(grupoId) => obterFn({ data: { phoneNumberId: numeroId, grupoId } })} convidar={async (grupoId, pessoasSelecionadas) => {
      const r = await convidarFn({ data: { phoneNumberId: numeroId, grupoId, pessoas: pessoasSelecionadas } });
      void queryClient.invalidateQueries({ queryKey: ["whatsapp-conversas"] });
      void queryClient.invalidateQueries({ queryKey: ["whatsapp-mensagens"] });
      return r;
    }} /> : null}</DialogContent></Dialog>
  </>;
}