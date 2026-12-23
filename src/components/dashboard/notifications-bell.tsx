import { useEffect, useState } from "react";
import { Bell, ChevronRight, CheckCircle2, AlertTriangle, Settings2 } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { listarTemplatesWhatsapp } from "@/lib/whatsapp-templates.functions";
import { listarNumerosWhatsapp } from "@/lib/whatsapp.functions";
import { getGeminiCredentialStatus } from "@/lib/whatsapp-ai.functions";
import { avisosRecuperacao } from "@/lib/recuperacao.functions";
import { obterArmazenamento } from "@/lib/armazenamento.functions";
import { PERCENTUAL_AVISO, percentualUso, precisaAvisar } from "@/lib/armazenamento";
import { useMeuAcesso } from "@/hooks/use-meu-acesso";
import { podeAcessar } from "@/lib/equipe";
import { abrirConversaPendente, EVENTO_ABRIR_CONVERSA } from "@/lib/abrir-conversa";
import { avisoSalaAgenda } from "@/lib/agenda.functions";
import { situacaoVoz } from "@/lib/voz.functions";
import { numeroBonito } from "@/lib/voz-numero";
import { HORAS_INCLUSAS, moedaVoz, SALDO_BAIXO } from "@/lib/voz-tarifas";

type Tipo = "aprovado" | "atualizacao" | "configuracao";
type Aviso = { id: string; tipo: Tipo; title: string; description: string; to: string; conversaId?: string; hash?: string };

const CHAVE_VISTOS = "omniasyn:avisos-vistos";
const icones = { aprovado: CheckCircle2, atualizacao: AlertTriangle, configuracao: Settings2 };
const cores = {
  aprovado: "bg-success/15 text-success",
  atualizacao: "bg-warning/15 text-warning",
  configuracao: "bg-primary/15 text-primary",
};

export function NotificationsBell() {
  const acesso = useMeuAcesso();
  const verWhats = !!acesso.data && podeAcessar("/whatsapp-numeros", acesso.data);
  const verTemplates = !!acesso.data && podeAcessar("/whatsapp-templates", acesso.data);
  const verIntegracoes = !!acesso.data && podeAcessar("/chaves-api", acesso.data);

  const templatesFn = useServerFn(listarTemplatesWhatsapp);
  const numerosFn = useServerFn(listarNumerosWhatsapp);
  const geminiFn = useServerFn(getGeminiCredentialStatus);
  const recuperacaoFn = useServerFn(avisosRecuperacao);
  const armazenamentoFn = useServerFn(obterArmazenamento);
  const salaFn = useServerFn(avisoSalaAgenda);
  const verAgenda = !!acesso.data && podeAcessar("/agenda", acesso.data);
  const sala = useQuery({ queryKey: ["agenda-sala-aviso"], queryFn: () => salaFn(), enabled: verAgenda, retry: false, refetchInterval: 30_000 });
  const verConfiguracoes = !!acesso.data && podeAcessar("/configuracoes", acesso.data);
  const armazenamento = useQuery({ queryKey: ["armazenamento"], queryFn: () => armazenamentoFn(), enabled: verConfiguracoes, retry: false, staleTime: 60_000, refetchInterval: 600_000 });

  const templates = useQuery({ queryKey: ["avisos-templates"], queryFn: () => templatesFn({ data: {} }), enabled: verTemplates, retry: false, refetchInterval: 120_000 });
  const numeros = useQuery({ queryKey: ["avisos-numeros"], queryFn: () => numerosFn(), enabled: verWhats, retry: false, refetchInterval: 120_000 });
  const gemini = useQuery({ queryKey: ["gemini-credential-status"], queryFn: () => geminiFn(), enabled: verIntegracoes, staleTime: 60_000 });

  const recuperacao = useQuery({ queryKey: ["avisos-recuperacao"], queryFn: () => recuperacaoFn(), enabled: verWhats, retry: false, refetchInterval: 120_000 });
  const verCobranca = !!acesso.data && (podeAcessar("/cobranca", acesso.data) || podeAcessar("/ligacao-numeros", acesso.data));
  const vozFn = useServerFn(situacaoVoz);
  const voz = useQuery({ queryKey: ["situacao-voz"], queryFn: () => vozFn(), enabled: verCobranca, retry: false, staleTime: 60_000, refetchInterval: 300_000 });
  const [vistos, setVistos] = useState<string[]>([]);
  const [aberto, setAberto] = useState(false);
  useEffect(() => {
    try { setVistos(JSON.parse(localStorage.getItem(CHAVE_VISTOS) ?? "[]")); } catch { /* ignora */ }
  }, []);
  useEffect(() => {
    const lida = (evento: Event) => {
      const id = (evento as CustomEvent<string>).detail;
      const ids = (recuperacao.data?.falhas ?? []).filter((f) => f.conversaId === id).map((f) => `ia-falha-${f.id}`);
      if (!ids.length) return;
      setVistos((atual) => {
        const novos = [...new Set([...atual, ...ids])].slice(-500);
        localStorage.setItem(CHAVE_VISTOS, JSON.stringify(novos));
        return novos;
      });
    };
    window.addEventListener("omniasyn-conversa-lida", lida);
    return () => window.removeEventListener("omniasyn-conversa-lida", lida);
  }, [recuperacao.data]);

  const avisos: Aviso[] = [];
  if (sala.data) {
    const { id, semLink, total } = sala.data;
    const verAssistentes = !!acesso.data && podeAcessar("/assistentes", acesso.data);
    avisos.push({ id, tipo: semLink ? "atualizacao" : "configuracao", title: semLink ? "Reuniões sem link de sala" : "Reuniões sem Google conectado", description: semLink ? `${semLink} reunião(ões) ainda sem link. Defina o link padrão nas opções do assistente para os próximos agendamentos; os atuais podem ser editados na Agenda.` : `${total} reunião(ões) na agenda do painel com link de sala. O Google Agenda não está conectado.`, to: semLink && verAssistentes ? "/assistentes" : "/agenda" });
  }
  if (armazenamento.data?.disponivel && precisaAvisar(armazenamento.data.usadoBytes)) {
    const usado = Math.floor(percentualUso(armazenamento.data.usadoBytes));
    // Reaparece a cada nova faixa de 10% acima do limite de aviso.
    avisos.push({ id: `armazenamento-${Math.floor(usado / 10) * 10}`, tipo: "atualizacao", title: `Armazenamento em ${usado}%`, description: `Sua conta passou de ${PERCENTUAL_AVISO}% do espaço disponível. Confira a otimização em Configurações.`, to: "/configuracoes", hash: "armazenamento" });
  }
  if (gemini.data && !gemini.data.configured) {
    avisos.push({ id: "gemini", tipo: "configuracao", title: "Configure a chave do Gemini", description: "Sem ela, os assistentes não conseguem responder.", to: "/chaves-api" });
  }
  if (verWhats && numeros.data && numeros.data.length === 0) {
    avisos.push({ id: "sem-numero", tipo: "configuracao", title: "Conecte um número de WhatsApp", description: "Nenhum número conectado à conta.", to: "/whatsapp-numeros" });
  }
  for (const n of numeros.data ?? []) {
    if (n.status === "conectado") continue;
    const nome = n.nome || n.verified_name || n.display_phone_number || "Número";
    avisos.push({
      id: `numero-${n.id}-${n.status}`,
      tipo: "atualizacao",
      title: `${nome}: atualização necessária`,
      description: n.activation_error || (n.status === "offline" ? "O número está desconectado da Meta." : "O número ainda não foi ativado."),
      to: "/whatsapp-numeros",
    });
  }
  if (templates.isError) {
    avisos.push({ id: "templates-erro", tipo: "atualizacao", title: "Atualize a conexão do WhatsApp", description: "Não foi possível consultar seus modelos na Meta.", to: "/whatsapp-numeros" });
  }
  for (const t of templates.data ?? []) {
    if (t.status === "APPROVED") {
      avisos.push({ id: `tpl-ok-${t.id}`, tipo: "aprovado", title: "Template aprovado", description: `O modelo "${t.name}" foi aprovado pela Meta.`, to: "/whatsapp-templates" });
    } else if (t.status === "REJECTED") {
      avisos.push({ id: `tpl-rej-${t.id}`, tipo: "atualizacao", title: "Template recusado", description: `O modelo "${t.name}" foi recusado pela Meta e precisa ser revisto.`, to: "/whatsapp-templates" });
    }
  }

  for (const f of recuperacao.data?.falhas ?? []) {
    avisos.push({ id: `ia-falha-${f.id}`, conversaId: f.conversaId, tipo: "atualizacao", title: "IA não conseguiu responder", description: `${f.nome} (+${f.telefone}) está sem resposta. Atenda pela conversa.`, to: "/whatsapp" });
  }
  if (recuperacao.data?.recuperadasHoje) {
    const n = recuperacao.data.recuperadasHoje;
    avisos.push({ id: `recuperadas-${new Date().toDateString()}-${n}`, tipo: "configuracao", title: "Conversas recuperadas hoje", description: `${n} ${n === 1 ? "conversa ficou" : "conversas ficaram"} sem resposta e ${n === 1 ? "foi atendida" : "foram atendidas"} pela verificação automática.`, to: "/whatsapp" });
  }

  // Abrir um aviso remove somente esse aviso; fechar o painel não lê os demais.
  if (voz.data?.ativa && voz.data.plano && !voz.data.isento) {
    const v = voz.data;
    const hoje = new Date().toDateString();
    if (v.saldo < SALDO_BAIXO) avisos.push({ id: `voz-saldo-${hoje}`, tipo: "atualizacao", title: "Saldo de ligações baixo", description: `Restam ${moedaVoz(v.saldo)}. Recarregue por Pix para as ligações não pararem.`, to: "/cobranca" });
    const parte = v.segundosMes / (HORAS_INCLUSAS * 3600);
    if (parte >= 0.8) avisos.push({ id: `voz-horas-${hoje.slice(4, 7)}-${parte >= 1 ? 100 : 80}`, tipo: "configuracao", title: parte >= 1 ? "Horas de ligação usadas" : "80% das horas de ligação usadas", description: parte >= 1 ? "As próximas ligações do mês usam a tarifa normal." : "Depois das horas incluídas, vale a tarifa normal.", to: "/cobranca" });
    for (const n of v.numeros) if (n.status === "suspenso" || (n.status === "ativo" && n.pago_ate && new Date(n.pago_ate).getTime() < Date.now())) avisos.push({ id: `voz-numero-${n.id}-${hoje}`, tipo: "atualizacao", title: "Mensalidade do número em aberto", description: `Recarregue o saldo para não perder o número ${n.numero ?? ""}.`, to: "/cobranca" });
  }
  if (voz.data?.ativa) {
    for (const n of voz.data.numeros) {
      if (n.status === "correcao") avisos.push({ id: `voz-correcao-${n.id}-${n.motivo ?? ""}`, tipo: "atualizacao", title: "Documento do número recusado", description: n.motivo ?? "Envie os documentos de novo.", to: "/ligacao-numeros" });
      else if (n.status === "ativo") avisos.push({ id: `voz-ativo-${n.id}`, tipo: "aprovado", title: "Seu número está pronto", description: `${numeroBonito(n.numero ?? "")} já pode ligar. Para receber, configure a Recepcionista IA.`, to: "/ligacao-numeros" });
      else if (n.status === "recusado") avisos.push({ id: `voz-recusado-${n.id}`, tipo: "atualizacao", title: "Pedido de número recusado", description: n.motivo ?? "O valor voltou para o saldo.", to: "/ligacao-numeros" });
    }
    const o = voz.data.operadora;
    const dia = new Date().toDateString();
    if (o && o.saldo !== null && o.saldo < 10) avisos.push({ id: `voz-operadora-${dia}`, tipo: "atualizacao", title: "Saldo baixo na Telnyx", description: `Restam US$ ${o.saldo.toFixed(2)}. Sem saldo, as ligações e compras de todos os clientes param.`, to: "/ligacao-numeros" });
    if (o?.parados.length) avisos.push({ id: `voz-parados-${dia}-${o.parados.length}`, tipo: "atualizacao", title: "Pedido de número parado", description: `${o.parados.length} pedido(s) precisam da sua atenção.`, to: "/ligacao-numeros" });
  }
  const lista = avisos.filter((a) => !vistos.includes(a.id));
  const naoVistos = lista.filter((a) => !vistos.includes(a.id));

  function abrirAviso(aviso: Aviso) {
    const novos = Array.from(new Set([...vistos, aviso.id])).slice(-500);
    localStorage.setItem(CHAVE_VISTOS, JSON.stringify(novos));
    setVistos(novos);
    setAberto(false);
    if (aviso.conversaId) {
      abrirConversaPendente.id = aviso.conversaId;
      window.dispatchEvent(new Event(EVENTO_ABRIR_CONVERSA));
    }
  }

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Notificações" className="relative rounded-xl text-muted-foreground hover:text-foreground">
          <Bell className="h-4 w-4" />
          {naoVistos.length > 0 && (
            <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
              {naoVistos.length > 99 ? "99+" : naoVistos.length}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="border-b border-border/60 px-4 py-3">
          <p className="text-sm font-semibold text-foreground">Notificações</p>
          <p className="text-xs text-muted-foreground">
            {lista.length === 0 ? "Nenhuma notificação no momento." : `${lista.length} notificação(ões).`}
          </p>
        </div>
        {lista.length > 0 && (
          <ul className="max-h-[320px] overflow-y-auto p-2">
            {lista.map((a) => {
              const Icon = icones[a.tipo];
              return (
                <li key={a.id}>
                  <Link to={a.to} {...(a.hash ? { hash: a.hash } : {})} onClick={() => abrirAviso(a)} className="flex items-start gap-3 rounded-lg p-2 transition-colors hover:bg-muted/60">
                    <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg ${cores[a.tipo]}`}>
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-foreground">{a.title}</span>
                      <span className="block text-xs text-muted-foreground">{a.description}</span>
                    </span>
                    <ChevronRight className="mt-2 h-4 w-4 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
