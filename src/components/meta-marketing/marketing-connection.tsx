import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Badge, Button, Select } from "@/design-system/the-cozy-codex-533835";
import { iniciarMarketing, concluirMarketing, statusMarketing, desconectarMarketing, consultarMarketing, pausarMarketing } from "@/lib/meta-marketing.functions";
import { mensagemErroMarketing } from "@/lib/meta-marketing-regras";
import type { PaginaMarketing } from "./marketing-page";

export function MarketingConnection({ pagina, contaId, onContaChange }: { pagina: PaginaMarketing; contaId: string; onContaChange: (id: string) => void }) {
  const statusFn = useServerFn(statusMarketing), iniciar = useServerFn(iniciarMarketing), concluir = useServerFn(concluirMarketing), desligar = useServerFn(desconectarMarketing), consultar = useServerFn(consultarMarketing), pausar = useServerFn(pausarMarketing);
  const cache = useQueryClient();
  const retorno = useRef(false);
  const [ocupado, setOcupado] = useState(false), [aviso, setAviso] = useState("");
  const [confirmacao, setConfirmacao] = useState<{ id: string; nome: string } | null>(null);
  const status = useQuery({ queryKey: ["meta-marketing-conexao"], queryFn: () => statusFn(), staleTime: 60_000, retry: false });
  const conta = status.data?.contas.find(c => c.id === contaId) ?? status.data?.contas[0];
  const dados = useQuery({ queryKey: ["meta-marketing-dados", pagina, conta?.id], queryFn: () => consultar({ data: { contaId: conta!.id, pagina: pagina === "origem" ? "campanhas" : pagina } }), enabled: Boolean(conta) && pagina !== "origem", staleTime: 15 * 60_000, retry: false });
  useEffect(() => {
    if (retorno.current) return;
    const url = new URL(window.location.href);
    const code = url.searchParams.get("code"), state = url.searchParams.get("state"), error = url.searchParams.get("error");
    if (!code && !error) return;
    retorno.current = true;
    for (const key of ["code", "state", "error", "error_description", "error_reason"]) url.searchParams.delete(key);
    window.history.replaceState(window.history.state, "", url.toString());
    if (error || !code || !state) { setAviso("A conexão foi cancelada ou voltou sem autorização válida. Inicie novamente."); return; }
    setOcupado(true);
    concluir({ data: { code, state } }).then(async () => { await cache.invalidateQueries({ queryKey: ["meta-marketing-conexao"] }); setAviso("Autorização de anúncios salva. As contas abaixo foram consultadas na Meta."); }).catch(e => setAviso(e instanceof Error ? e.message : "Falha na autorização.")).finally(() => setOcupado(false));
  }, [concluir, cache]);
  async function conectar() {
    setOcupado(true); setAviso("");
    try { const r = await iniciar(); window.location.assign(r.url); } catch (e) { setAviso(e instanceof Error ? e.message : "Não foi possível conectar."); setOcupado(false); }
  }
  async function desconectar() {
    setOcupado(true);
    try { await desligar(); cache.removeQueries({ queryKey: ["meta-marketing-dados"] }); await cache.invalidateQueries({ queryKey: ["meta-marketing-conexao"] }); setAviso("Conexão removida da Omniasyn. Nenhuma campanha foi alterada."); } catch(e) { setAviso(e instanceof Error ? e.message : "Falha ao desconectar."); } finally { setOcupado(false); }
  }
  async function confirmarPausa() {
    if (!confirmacao || !conta) return;
    setOcupado(true);
    try { await pausar({ data: { contaId: conta.id, campanhaId: confirmacao.id, confirmado: true } }); setConfirmacao(null); await cache.invalidateQueries({ queryKey: ["meta-marketing-dados"] }); setAviso("Pausa confirmada pela Meta."); } catch(e) { setAviso(e instanceof Error ? e.message : "A pausa não foi confirmada."); } finally { setOcupado(false); }
  }
  const mensagemErro = status.error ?? dados.error;
  return <section aria-label="Integração real com a Meta">
    <div className="meta-marketing-connection">
      <div><h2>Conexão real de anúncios</h2><p>{status.isPending ? "Verificando preparação..." : status.error ? "Não foi possível verificar a conexão" : status.data?.conectado ? "Autorização salva · contas consultadas na Meta" : status.data?.pronto ? "Pronto para iniciar a autorização" : "Ativação do armazenamento externo pendente"}</p></div>
      <div className="meta-marketing-actions"><Button onClick={conectar} disabled={ocupado || status.isPending || !status.data?.pronto || !status.data?.titular}>{status.data?.conectado ? "Reconectar anúncios Meta" : "Conectar anúncios Meta"}</Button>{status.data?.conectado && status.data.titular && <Button variant="outline" onClick={desconectar} disabled={ocupado}>Desconectar anúncios</Button>}</div>
    </div>
    {!status.isPending && !status.data?.pronto && !status.error && <Alert variant="warning">Antes de conectar, execute a preparação da tabela meta_marketing_conexoes no banco externo e registre https://app.omniasyn.com/meta-metricas como URL de retorno OAuth no seu aplicativo Meta.</Alert>}
    {mensagemErro && <Alert variant="destructive">{mensagemErroMarketing(mensagemErro)}</Alert>}
    {aviso && <p role="status">{aviso}</p>}
    {status.data?.conectado && <>
      <label htmlFor="meta-conta-real">Conta de anúncios<Select id="meta-conta-real" value={conta?.id ?? ""} onChange={e => onContaChange(e.target.value)}>{status.data.contas.map(c => <option key={c.id} value={c.id}>{c.name} · {c.id}</option>)}</Select></label>
      {status.data.parcial && <Alert variant="warning">A lista mostra a primeira página de até 100 contas. Contas posteriores ainda não estão disponíveis neste seletor.</Alert>}
      {!conta && <Alert variant="warning">A Meta não retornou contas de anúncios para esta autorização. Confira o acesso do seu usuário aos ativos.</Alert>}
    </>}
    {conta && pagina !== "origem" && <>
      <p>Moeda: {conta.currency} · Fuso: {conta.timezone_name}{pagina === "metricas" ? " · Últimos 30 dias (período da Meta)" : ""}</p>
      <Button variant="outline" disabled={dados.isFetching || ocupado} onClick={() => void dados.refetch()}>Atualizar dados da Meta</Button>
      {dados.isPending && <p role="status">Consultando dados reais...</p>}
      {dados.data?.parcial && <Alert variant="warning">Resultado parcial: primeira página de até 100 registros. Não representa o total da conta.</Alert>}
      {dados.data && !dados.data.linhas.length && <p>Nenhum registro retornado pela Meta para esta consulta.</p>}
      {dados.data && dados.data.linhas.length > 0 && <div className="meta-marketing-table" role="region" aria-label="Dados retornados pela Meta" tabIndex={0}><table><thead><tr><th scope="col">{pagina === "metricas" ? "Campanha" : "Nome"}</th>{pagina === "metricas" ? <><th scope="col">Investimento ({conta.currency})</th><th scope="col">Impressões</th><th scope="col">Cliques no destino</th></> : pagina === "campanhas" ? <><th scope="col">Status configurado</th><th scope="col">Status efetivo</th><th scope="col">Objetivo</th><th scope="col">Ações</th></> : <><th scope="col">Tipo</th><th scope="col">Descrição</th></>}</tr></thead>
      <tbody>{dados.data.linhas.map((r, i) => <tr key={String(r["id"] ?? r["campaign_id"] ?? i)}><td>{r["name"] ?? r["campaign_name"] ?? "Sem nome"}</td>{pagina === "metricas" ? <><td>{r["spend"] ?? "—"}</td><td>{r["impressions"] ?? "—"}</td><td>{r["inline_link_clicks"] ?? "—"}</td></> : pagina === "campanhas" ? <><td><Badge>{r["status"] ?? "Indisponível"}</Badge></td><td>{r["effective_status"] ?? "—"}</td><td>{r["objective"] ?? "—"}</td><td><Button variant="outline" size="sm" disabled={ocupado || !status.data?.titular || !status.data?.gerenciar || r["status"] !== "ACTIVE"} onClick={() => setConfirmacao({ id: String(r["id"]), nome: String(r["name"]) })}>Pausar campanha</Button></td></> : <><td>{r["subtype"] ?? "—"}</td><td>{r["description"] ?? "—"}</td></>}</tr>)}</tbody></table></div>}
    </>}
    {confirmacao && <section className="meta-marketing-guide" role="region" aria-label="Confirmar pausa"><h3>Pausar {confirmacao.nome}?</h3><p>A campanha real será pausada na Meta. Isso pode interromper a entrega dos anúncios. Não será reativada automaticamente.</p><div className="meta-marketing-actions"><Button disabled={ocupado} onClick={confirmarPausa}>Confirmar pausa na Meta</Button><Button variant="outline" disabled={ocupado} onClick={() => setConfirmacao(null)}>Cancelar pausa</Button></div></section>}
  </section>;
}
