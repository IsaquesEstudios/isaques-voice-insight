import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Pause, Pencil, Play } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { dataEHora, proximoInicio, type CampanhaResumo, type ContatoResumo } from "@/lib/campanha-ia";
import { translateError } from "@/lib/error-messages";
import { listarContatosCampanha, mudarCampanha } from "@/lib/ligacao.functions";
import { RESULTADOS_IA, type ResultadoIa } from "@/lib/ligacao-ia";
import { moedaVoz } from "@/lib/voz-tarifas";

export const CAMPANHAS_KEY = ["campanhas-ia"];
const SITUACOES = { ativa: "Em andamento", pausada: "Pausada", concluida: "Concluída" } as const;
export const situacaoDaCampanha = (c: CampanhaResumo) => (c.status === "ativa" && c.inicio ? "Agendada" : SITUACOES[c.status]);

const horario = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function situacao(c: ContatoResumo) {
  if (c.status === "pendente") return c.tentativas ? `Não atendeu. Nova tentativa a partir de ${horario(c.proxima_em)}` : "Na fila";
  if (c.status === "chamando") return "Em ligação";
  if (c.status === "nao_atendeu") return `Não atendeu em ${c.tentativas} tentativa(s)`;
  if (c.status === "nao_ligar") return RESULTADOS_IA.nao_ligar;
  if (c.status === "falhou") return "Número inválido";
  return RESULTADOS_IA[c.resultado as ResultadoIa] ?? "Conversou, sem resumo";
}

const FILTROS = {
  todos: ["Todos", () => true],
  cumpridos: ["Objetivo cumprido", (c) => c.status === "concluido" && c.resultado === "cumprido"],
  outros: ["Não cumprido", (c) => c.status === "concluido" && c.resultado !== "cumprido"],
  fila: ["Na fila", (c) => c.status === "pendente" || c.status === "chamando"],
  sem: ["Sem conversa", (c) => ["nao_atendeu", "falhou", "nao_ligar"].includes(c.status)],
} satisfies Record<string, [string, (c: ContatoResumo) => boolean]>;

/** Por que a campanha ainda não está ligando; vazio quando está. */
export function esperaDaCampanha(c: CampanhaResumo) {
  if (c.inicio) return `Começa ${dataEHora(c.inicio)}.`;
  if (c.atendendo && c.na_fila) return `${c.atendendo === 1 ? "Uma conversa está" : `${c.atendendo} conversas estão`} com atendente agora. Se a lista estiver parada, ela continua sozinha quando a conversa acabar.`;
  const quando = c.status === "ativa" && c.na_fila ? proximoInicio(c, new Date()) : "";
  return quando ? `Fora do horário de ligar. Continua ${quando}.` : "";
}

export function CampanhaIaDetalhe({ campanha: c, onEditar }: { campanha: CampanhaResumo; onEditar: () => void }) {
  const cliente = useQueryClient();
  const [filtro, setFiltro] = useState<keyof typeof FILTROS>("todos");
  const q = useQuery({ queryKey: [...CAMPANHAS_KEY, c.id], queryFn: () => listarContatosCampanha({ data: { id: c.id } }), refetchInterval: c.status === "ativa" || c.na_fila ? 5_000 : false });
  const contatos = q.data ?? [];
  const mudar = useMutation({
    mutationFn: () => mudarCampanha({ data: { id: c.id, status: c.status === "ativa" ? "pausada" : "ativa" } }),
    onSuccess: (r) => { if (!r.ok) toast.error(r.erro); void cliente.invalidateQueries({ queryKey: CAMPANHAS_KEY }); },
    onError: (e) => toast.error(translateError(e)),
  });
  const feitos = c.total - c.na_fila;
  const espera = esperaDaCampanha(c);
  const visiveis = contatos.filter(FILTROS[filtro][1]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">{c.nome}</h2>
          <p className="text-sm text-muted-foreground">{situacaoDaCampanha(c)}</p>
          {espera ? <p role="status" className="max-w-prose text-sm font-medium">{espera}{c.na_fila === c.total ? " Para mudar o início, use Editar." : ""}</p> : null}
          {c.motivo ? <p role="status" className="max-w-prose text-sm font-medium text-destructive">{c.motivo}</p> : null}
        </div>
        {c.status !== "concluida" ? (
          <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={onEditar}><Pencil className="mr-2 h-4 w-4" />Editar</Button>
          <Button variant="outline" disabled={mudar.isPending} onClick={() => mudar.mutate()}>
            {c.status === "ativa" ? <Pause className="mr-2 h-4 w-4" /> : <Play className="mr-2 h-4 w-4" />}{c.status === "ativa" ? "Pausar" : "Continuar"}
          </Button>
          </div>
        ) : null}
      </div>
      <div className="space-y-2">
        <Progress value={c.total ? (feitos / c.total) * 100 : 0} className="h-2" aria-label="Andamento da campanha" />
        <p className="text-sm">{feitos} de {c.total} contatos finalizados. {c.cumpridos} com objetivo cumprido. Custo até agora: {moedaVoz(c.custo)}.</p>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar contatos">
        {(Object.keys(FILTROS) as (keyof typeof FILTROS)[]).map((f) => (
          <Button key={f} size="sm" variant={filtro === f ? "default" : "outline"} aria-pressed={filtro === f} onClick={() => setFiltro(f)}>{FILTROS[f][0]} ({contatos.filter(FILTROS[f][1]).length})</Button>
        ))}
      </div>
      {q.isLoading ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Carregando contatos</p>
        : q.isError ? <p role="alert" className="text-sm text-destructive">Não foi possível carregar os contatos. {translateError(q.error)}</p>
          : !visiveis.length ? <p className="text-sm text-muted-foreground">Nenhum contato aqui.</p> : (
            <ul className="divide-y divide-border rounded-xl border border-border">
              {visiveis.map((x) => (
                <li key={x.id} className="grid gap-1 px-4 py-3 sm:grid-cols-[14rem_1fr] sm:gap-4">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{x.nome}</p>
                    {x.nome !== x.telefone ? <p className="text-sm tabular-nums text-muted-foreground">{x.telefone}</p> : null}
                  </div>
                  <div className="min-w-0 text-sm">
                    <p className="font-medium">{situacao(x)}</p>
                    {x.resumo && x.status !== "pendente" ? <p className="text-muted-foreground">{x.resumo}</p> : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
    </div>
  );
}
