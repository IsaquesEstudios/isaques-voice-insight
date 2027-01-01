import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Alert, Button, Card, Select } from "@/design-system/the-cozy-codex-533835";
import { contasDisponiveis, desconectarRedeGoogle, escolherConta, urlConexaoRedeGoogle } from "@/lib/redes-google.functions";
import { NOMES_SERVICO, type ServicoGoogle } from "@/lib/redes-google-regras";
import { apoio, Campo, FalhaCarregar, mensagem, titulo, useConexaoGoogle } from "./pagina";

const RETORNO: Record<string, string> = {
  cancelado: "A conexão foi cancelada antes de terminar.",
  permissao: "Faltou uma permissão. Conecte de novo e mantenha todas as opções marcadas na tela do Google.",
  sem_canal: "Esta conta do Google não tem um canal no YouTube. Entre com a conta do canal.",
  erro: "Não foi possível concluir a conexão. Tente novamente.",
};
const USO: Record<ServicoGoogle, string[]> = {
  youtube: ["Ver as métricas do canal e dos vídeos.", "Ler comentários e publicar as respostas que você enviar.", "Publicar os vídeos que você criar aqui."],
  google_negocio: ["Ver as métricas da empresa na busca e no Maps.", "Ler avaliações e publicar as respostas que você enviar.", "Publicar novidades, ofertas e eventos que você criar aqui."],
};

export function ConexaoGoogleCard({ servico }: { servico: ServicoGoogle }) {
  const nome = NOMES_SERVICO[servico], cliente = useQueryClient();
  const { consulta, conta } = useConexaoGoogle(servico);
  const pedirUrl = useServerFn(urlConexaoRedeGoogle), listar = useServerFn(contasDisponiveis), gravar = useServerFn(escolherConta), sair = useServerFn(desconectarRedeGoogle);
  const [confirmar, setConfirmar] = useState(false), [escolha, setEscolha] = useState(""), [trocar, setTrocar] = useState(false);
  const conectado = consulta.data?.conectado ?? false;
  const escolhendo = servico === "google_negocio" && conectado && (!conta || trocar);
  const contas = useQuery({ queryKey: ["rede-google-contas", servico], queryFn: () => listar({ data: { servico } }), enabled: escolhendo, retry: false });
  const atualizar = () => Promise.all([cliente.invalidateQueries({ queryKey: ["rede-google", servico] }), cliente.removeQueries({ queryKey: ["rede-google-contas", servico] }), cliente.removeQueries({ queryKey: [`dados-${servico}`] }), cliente.removeQueries({ queryKey: ["publicacoes-google", servico] })]);

  useEffect(() => {
    const url = new URL(window.location.href), r = url.searchParams.get("google");
    if (!r) return;
    url.searchParams.delete("google"); window.history.replaceState(window.history.state, "", url);
    if (r === "ok") toast.success(`${nome} conectado.`);
    else if (r === "escolher") toast.success("Conta do Google conectada. Agora escolha a empresa.");
    else toast.error(RETORNO[r] ?? RETORNO["erro"]!);
  }, [nome]);

  const conectar = useMutation({ mutationFn: () => pedirUrl({ data: { servico } }), onSuccess: (r) => window.location.assign(r.url), onError: (e) => toast.error(mensagem(e, "Não foi possível abrir o Google.")) });
  const salvar = useMutation({ mutationFn: () => gravar({ data: { servico, contaId: escolha } }), onSuccess: async (r) => { await atualizar(); setTrocar(false); toast.success(`${r.nome} escolhida.`); }, onError: (e) => toast.error(mensagem(e, "Não foi possível salvar.")) });
  const desconectar = useMutation({
    mutationFn: () => sair({ data: { servico } }),
    onSuccess: async (r) => {
      await atualizar(); setConfirmar(false);
      toast.success(r.revogado ? `${nome} desconectado.` : `${nome} desconectado do Omniasyn. Sua conta do Google continua autorizada; para retirar tudo, use as permissões da conta do Google.`, { duration: 9000 });
    },
    onError: (e) => toast.error(mensagem(e, "Não foi possível desconectar.")),
  });

  if (consulta.isPending) return <p className={apoio} role="status">Consultando a conexão…</p>;
  if (consulta.isError || consulta.data?.aviso) return <FalhaCarregar texto={consulta.data?.aviso ?? "Não foi possível consultar a conexão."} tentar={() => void consulta.refetch()} />;
  return (
    <Card>
      <div className="flex flex-col gap-[var(--space-5)]">
        <div className="flex flex-col gap-[var(--space-2)]">
          <h2 className={titulo}>{conta ? conta.nome : conectado ? "Escolha a empresa" : `Conectar o ${nome}`}</h2>
          {conectado ? <p className={apoio}>Conectado com {consulta.data?.email ?? "sua conta do Google"}.</p>
            : <><p className={apoio}>Você entra com sua conta do Google e autoriza o Omniasyn a:</p><ul className={`list-disc pl-[var(--space-5)] ${apoio}`}>{USO[servico].map((u) => <li key={u}>{u}</li>)}</ul></>}
        </div>

        {escolhendo ? (
          contas.isPending ? <p className={apoio} role="status">Buscando suas empresas no Google…</p>
          : contas.isError ? <FalhaCarregar texto={mensagem(contas.error, "Não foi possível buscar as empresas.")} tentar={() => void contas.refetch()} />
          : !contas.data.length ? <Alert variant="warning">Esta conta do Google não administra nenhuma empresa. Conecte a conta que é dona ou administradora do perfil.</Alert>
          : <form className="flex flex-col gap-[var(--space-3)]" onSubmit={(e) => { e.preventDefault(); salvar.mutate(); }}>
              <Campo id="empresa" nome="Empresa" ajuda={conta ? "Trocar de empresa cancela as publicações agendadas da atual." : undefined}>
                <Select id="empresa" value={escolha} disabled={salvar.isPending} onChange={(e) => setEscolha(e.target.value)}><option value="">Selecione</option>{contas.data.map((c) => <option key={c.id} value={c.id}>{c.nome}{c.detalhe ? ` — ${c.detalhe}` : ""}</option>)}</Select>
              </Campo>
              <div className="flex flex-wrap gap-[var(--space-2)]"><Button type="submit" disabled={!escolha || salvar.isPending}>{salvar.isPending ? "Salvando…" : "Usar esta empresa"}</Button>{conta ? <Button type="button" variant="ghost" disabled={salvar.isPending} onClick={() => setTrocar(false)}>Manter a atual</Button> : null}</div>
            </form>
        ) : null}

        {confirmar ? (
          <Alert variant="warning"><div className="flex flex-col gap-[var(--space-3)]">
            <span>Desconectar apaga deste painel os dados do {nome}, inclusive as publicações agendadas. O que já foi publicado continua no ar.</span>
            <div className="flex flex-wrap gap-[var(--space-2)]"><Button type="button" size="sm" variant="destructive" disabled={desconectar.isPending} onClick={() => desconectar.mutate()}>{desconectar.isPending ? "Desconectando…" : "Desconectar"}</Button><Button type="button" size="sm" variant="outline" disabled={desconectar.isPending} onClick={() => setConfirmar(false)}>Manter conectado</Button></div>
          </div></Alert>
        ) : (
          <div className="flex flex-wrap gap-[var(--space-2)]">
            <Button type="button" variant={conectado ? "outline" : "primary"} disabled={conectar.isPending} onClick={() => conectar.mutate()}>{conectar.isPending ? "Abrindo o Google…" : conectado ? "Conectar outra conta" : "Conectar com o Google"}</Button>
            {servico === "google_negocio" && conta && !trocar ? <Button type="button" variant="outline" onClick={() => setTrocar(true)}>Trocar empresa</Button> : null}
            {conectado ? <Button type="button" variant="ghost" onClick={() => setConfirmar(true)}>Desconectar</Button> : null}
          </div>
        )}

        <p className={apoio}>
          {servico === "youtube" ? <>Ao conectar, você concorda com os <a className="underline" href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">Termos de Serviço do YouTube</a>. </> : null}
          Veja a <a className="underline" href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Política de Privacidade do Google</a>, a <a className="underline" href="/privacidade" target="_blank" rel="noreferrer">do Omniasyn</a> e as <a className="underline" href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">permissões da sua conta do Google</a>.
        </p>
      </div>
    </Card>
  );
}
