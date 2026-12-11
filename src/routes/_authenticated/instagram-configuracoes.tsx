import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Instagram } from "lucide-react";
import { DashboardShell } from "@/components/dashboard/shell";
import { InstagramNavegacao } from "@/components/instagram/instagram-navegacao";
import { RedesSociaisFaixa } from "@/components/whatsapp/whatsapp-navegacao";
import { Alert, Button, Card, Select, Switch } from "@/design-system/the-cozy-codex-533835";
import { useInstagram, BarraConexaoInstagram, SeletorContaInstagram, lerRetornoOAuthInstagram } from "@/lib/instagram-conexao";
import { configuracaoIaDirect, salvarIaDirect } from "@/lib/instagram-direct.functions";

export const Route = createFileRoute("/_authenticated/instagram-configuracoes")({
  head: () => ({ meta: [
    { title: "Configurações do Instagram — Omniasyn" },
    { name: "description", content: "Conecte sua conta do Instagram e configure o atendimento automático por IA." },
    { property: "og:title", content: "Configurações do Instagram — Omniasyn" },
    { property: "og:description", content: "Conexão do Instagram e IA do Direct na Omniasyn." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: ConfiguracoesPage,
});

function ConfiguracoesPage() {
  const ig = useInstagram();
  const queryClient = useQueryClient();
  const configFn = useServerFn(configuracaoIaDirect), salvarFn = useServerFn(salvarIaDirect);
  const config = useQuery({ queryKey: ["instagram-direct-config", ig.conexao?.igId], enabled: Boolean(ig.conexao), staleTime: 60_000,
    queryFn: () => { if (!ig.conexao) throw new Error("Instagram não conectado."); return configFn({ data: ig.conexao }); },
  });
  const [automatico, setAutomatico] = useState(false);
  const [agente, setAgente] = useState("");
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { setAutomatico(config.data?.automatico ?? false); setAgente(config.data?.agentId ?? ""); }, [config.data?.automatico, config.data?.agentId]);
  useEffect(() => {
    const retorno = lerRetornoOAuthInstagram();
    if (!retorno) return;
    if (!retorno.ok) {
      toast.error(retorno.erro);
      return;
    }
    void ig.finalizarConexao(retorno.code, retorno.redirectUri);
  }, []);
  const bloqueado = !ig.conexao || salvando || config.isPending || Boolean(config.data?.aviso) || config.isError;

  async function salvar() {
    if (!ig.conexao) return;
    setSalvando(true);
    try {
      await salvarFn({ data: { ...ig.conexao, automatico, agentId: agente || null } });
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["instagram-direct-config"] }), queryClient.invalidateQueries({ queryKey: ["instagram-direct"] })]);
      toast.success(automatico ? "IA ativada para todas as conversas do Direct." : "Configuração de IA salva.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar a IA."); }
    finally { setSalvando(false); }
  }

  return <DashboardShell><div className="flex flex-col gap-[var(--space-6)]">
    <RedesSociaisFaixa navegacao={<InstagramNavegacao />}>
      <div className="redes-sociais-identidade">
        <h1 className="flex items-center gap-[var(--space-3)] text-[length:var(--text-2xl)] font-[number:var(--weight-bold)] text-foreground"><Instagram className="h-[var(--space-6)] w-[var(--space-6)]" aria-hidden="true" />Configurações</h1>
        <SeletorContaInstagram ig={ig} />
      </div>
    </RedesSociaisFaixa>
    {ig.conexao ? <>
    <BarraConexaoInstagram ig={ig} />
    <Card>
      <form className="grid gap-[var(--space-6)] md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); salvar(); }}>
        <div className="flex flex-col gap-[var(--space-2)]">
          <h2 className="text-[length:var(--text-lg)] font-[number:var(--weight-semibold)] text-foreground">Atendimento automático por IA</h2>
          <p className="text-[length:var(--text-sm)] text-muted-foreground">Enquanto estiver ativo, a IA escolhida responde automaticamente todas as pessoas que falarem com você no Direct, incluindo respostas aos seus stories, menções, fotos, áudios e publicações compartilhadas.</p>
          <p className="text-[length:var(--text-sm)] text-muted-foreground">Quando alguém da equipe responde ou assume uma conversa, a IA para naquela conversa. As respostas seguem a regra da Meta: só até 24 horas depois da última mensagem do cliente.</p>
        </div>
        <div className="flex flex-col gap-[var(--space-4)]">
          {config.data?.aviso || config.isError ? <Alert variant="warning">{config.data?.aviso ?? "Não foi possível carregar a configuração da IA."}</Alert> : null}
          <div className="flex flex-col gap-[var(--space-2)]">
            <label htmlFor="assistente-instagram" className="text-[length:var(--text-sm)] font-[number:var(--weight-medium)] text-foreground">IA que fará os atendimentos</label>
            <Select id="assistente-instagram" value={agente} onChange={(e) => setAgente(e.target.value)} disabled={bloqueado}>
              <option value="">{config.isPending && ig.conexao ? "Carregando IAs…" : "Selecione uma IA"}</option>
              {config.data?.agentes.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </Select>
            {config.data && !config.data.agentes.length ? <p className="text-[length:var(--text-sm)] text-muted-foreground">Nenhuma IA criada ainda. <Link to="/assistentes" className="underline">Criar uma IA</Link></p> : null}
          </div>
          <div className="flex items-center justify-between gap-[var(--space-4)]">
            <label htmlFor="automatico-instagram" className="text-[length:var(--text-sm)] font-[number:var(--weight-medium)] text-foreground">Responder automaticamente {automatico ? "(Ativo)" : "(Pausado)"}</label>
            <Switch id="automatico-instagram" checked={automatico} disabled={bloqueado} onChange={(e) => setAutomatico(e.target.checked)} />
          </div>
          <div><Button type="submit" disabled={bloqueado || (automatico && !agente)}>{salvando ? "Salvando…" : "Salvar"}</Button></div>
        </div>
      </form>
    </Card>
    </> : <section aria-label="Conexão do Instagram" className="flex min-h-[calc(var(--space-12)*8)] flex-col items-center justify-center gap-[var(--space-4)]">
      <Button onClick={ig.conectar} disabled={ig.carregando || ig.verificando}>
        <Instagram className="h-[var(--space-5)] w-[var(--space-5)]" aria-hidden="true" />
        {ig.verificando ? "Consultando conexão…" : ig.carregando ? "Conectando…" : "Conectar Instagram"}
      </Button>
      {ig.aviso ? <Alert variant="warning">{ig.aviso}</Alert> : null}
    </section>}
  </div></DashboardShell>;
}
