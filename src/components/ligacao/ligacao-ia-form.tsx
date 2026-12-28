import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Plus, X } from "lucide-react";
import { useId } from "react";

import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { idiomaDoAgente, IDIOMAS, promptUnificado } from "@/lib/assistente-config";
import { normalizarTelefone } from "@/lib/campanha-csv";
import { marcadoresSemColuna } from "@/lib/campanha-ia";
import { translateError } from "@/lib/error-messages";
import { cortarConhecimento, JEITOS, LIMITE_REDIRECIONAMENTOS, normalizarVoz, VELOCIDADES } from "@/lib/ligacao-ia";
import { classificarNumero } from "@/lib/voz-tarifas";
import { vozDoAtendente } from "@/lib/vozes-atendente";
import { listWhatsappAiAgents } from "@/lib/whatsapp-ai.functions";

export type FormLigacaoIa = { id_assistente: string; objetivo: string; saudacao: string; transferencias: string[] };
export const FORM_LIGACAO_IA: FormLigacaoIa = { id_assistente: "", objetivo: "", saudacao: "", transferencias: [""] };
const SEM_AGENTE = "nenhum";

/** Só os números escritos, no formato da ligação. */
export const numerosEscritos = (lista: string[]) => [...new Set(lista.filter((n) => n.trim()).map(normalizarTelefone))];

/** O que ainda falta para poder ligar, em uma frase. Vazio = pronto. */
export function pendenciaIa(f: FormLigacaoIa) {
  if (!f.objetivo.trim()) return "Escreva a missão da ligação.";
  if (!f.saudacao.trim()) return "Escreva a primeira mensagem.";
  const falta = marcadoresSemColuna(f, []);
  if (falta.length) return `Troque ${falta.map((c) => `[${c}]`).join(", ")} pelo texto certo.`;
  if (numerosEscritos(f.transferencias).some((n) => !classificarNumero(n))) return "Confira o número de redirecionamento: use DDD e número.";
  return "";
}

type AgenteSalvo = { id: string; name: string; language?: string | null; knowledge?: string | null; quando_redirecionar?: string | null; assuntos?: unknown; voz?: unknown };

/** Agente de IA que fala na ligação: o prompt e a voz vêm dele e só mudam em Assistentes Virtuais. */
export function EscolhaAgente({ valor, onChange, semAgente = "Nenhum, só a missão" }: { valor: string; onChange: (id: string) => void; /** Texto da opção sem agente; null = escolher é obrigatório. */ semAgente?: string | null }) {
  const q = useQuery({ queryKey: ["whatsapp-ai-agents"], queryFn: () => listWhatsappAiAgents() });
  const agentes = (q.data ?? []) as AgenteSalvo[];
  const agente = agentes.find((a) => a.id === valor);
  const prompt = agente ? promptUnificado(agente).trim() : "";
  const voz = normalizarVoz(agente?.voz);
  const cabem = cortarConhecimento(prompt).length;
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Label htmlFor="ia-agente">Agente de IA</Label>
        <Select value={valor || (semAgente ? SEM_AGENTE : "")} onValueChange={(v) => onChange(v === SEM_AGENTE ? "" : v)}>
          <SelectTrigger id="ia-agente"><SelectValue placeholder="Escolha um agente" /></SelectTrigger>
          <SelectContent>
            {semAgente ? <SelectItem value={SEM_AGENTE}>{semAgente}</SelectItem> : null}
            {agentes.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
          </SelectContent>
        </Select>
        {q.isError ? <p role="alert" className="text-sm text-destructive">Não foi possível carregar os agentes. {translateError(q.error)}</p>
          : q.isSuccess && !agentes.length ? <p className="text-sm text-muted-foreground">Nenhum agente criado ainda. <Link to="/assistentes" className="font-medium text-primary underline-offset-4 hover:underline">Criar agente</Link></p>
            : q.isSuccess && valor && !agente ? <p role="alert" className="text-sm text-destructive">O agente escolhido não existe mais. Escolha outro.</p> : null}
      </div>
      {agente ? (
        <Collapsible className="rounded-xl border border-border">
          <CollapsibleTrigger className="group flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left transition-colors hover:bg-foreground/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span className="min-w-0">
              <span className="block text-sm font-semibold">Prompt e voz de {agente.name}</span>
              <span className="block text-sm text-muted-foreground">Voz {vozDoAtendente(voz.voz_id).nome}, velocidade {VELOCIDADES[voz.velocidade].toLowerCase()}, jeito {JEITOS[voz.jeito].toLowerCase()}, em {IDIOMAS[idiomaDoAgente(agente.language)]}</span>
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none" />
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-3 px-4 pb-4 pt-1">
            <p className="max-h-72 max-w-prose overflow-y-auto whitespace-pre-wrap break-words text-sm">{prompt || "Este agente ainda não tem prompt."}</p>
            <Link to="/assistentes" className="inline-block text-sm font-medium text-primary underline-offset-4 hover:underline">Mudar em Assistentes Virtuais</Link>
          </CollapsibleContent>
        </Collapsible>
      ) : null}
      {cabem < prompt.length ? <p role="status" className="text-sm font-medium">O prompt tem {prompt.length.toLocaleString("pt-BR")} letras. Na ligação entram as primeiras {cabem.toLocaleString("pt-BR")}.</p> : null}
    </div>
  );
}

/** Quem recebe a ligação. Com `varios`, a ordem da lista é a ordem de chamada. */
export function NumerosRedirecionamento({ valor, onChange, varios = false }: { valor: string[]; onChange: (n: string[]) => void; varios?: boolean }) {
  const id = useId();
  const linhas = valor.length ? valor : [""];
  const trocar = (i: number, v: string) => onChange(linhas.map((n, x) => (x === i ? v : n)));
  return (
    <div role="group" aria-labelledby={`${id}-titulo`} className="space-y-2">
      <Label asChild><span id={`${id}-titulo`}>{varios ? "Redirecionar para" : "Número de redirecionamento (opcional)"}</span></Label>
      {linhas.map((n, i) => (
        <div key={i} className="flex gap-2">
          <Input inputMode="tel" maxLength={20} value={n} onChange={(e) => trocar(i, e.target.value)} placeholder="11 99999-9999" aria-label={varios ? `Número ${i + 1}` : "Número de redirecionamento"} aria-describedby={`${id}-ajuda`} aria-invalid={!!n.trim() && !classificarNumero(normalizarTelefone(n))} />
          {linhas.length > 1 ? <Button type="button" variant="ghost" size="icon" className="shrink-0" aria-label={`Remover número ${i + 1}`} onClick={() => onChange(linhas.filter((_, x) => x !== i))}><X className="h-4 w-4" /></Button> : null}
        </div>
      ))}
      {varios && linhas.length < LIMITE_REDIRECIONAMENTOS ? <Button type="button" variant="outline" size="sm" onClick={() => onChange([...linhas, ""])}><Plus className="mr-1 h-4 w-4" />Adicionar número</Button> : null}
      <p id={`${id}-ajuda`} className="text-sm text-muted-foreground">
        {varios ? "A IA chama na ordem. Se um não atender em 20 segundos, tenta o próximo." : "Quando a pessoa pedir para falar com alguém, a IA chama este número para a mesma ligação."}
      </p>
    </div>
  );
}

/** Ligação para uma pessoa: agente, missão, primeira mensagem e redirecionamento. */
export function LigacaoIaForm({ valor, onChange }: { valor: FormLigacaoIa; onChange: (f: FormLigacaoIa) => void }) {
  const mudar = (m: Partial<FormLigacaoIa>) => onChange({ ...valor, ...m });
  return (
    <div className="space-y-5">
      <EscolhaAgente valor={valor.id_assistente} onChange={(id_assistente) => mudar({ id_assistente })} />
      <div className="space-y-2">
        <Label htmlFor="ia-objetivo">Missão</Label>
        <Textarea id="ia-objetivo" rows={4} maxLength={4000} value={valor.objetivo} onChange={(e) => mudar({ objetivo: e.target.value })} placeholder="Confirmar com a Ana a consulta de terça, às 14h30. Se não puder, oferecer quinta às 10h." />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="ia-saudacao">Primeira mensagem</Label>
          <Textarea id="ia-saudacao" rows={3} maxLength={500} value={valor.saudacao} onChange={(e) => mudar({ saudacao: e.target.value })} placeholder="Oi, Ana! Sou a assistente virtual da Clínica Sorriso." aria-describedby="ia-saudacao-ajuda" />
          <p id="ia-saudacao-ajuda" className="text-sm text-muted-foreground">Diga quem está ligando e que é uma assistente virtual.</p>
        </div>
        <NumerosRedirecionamento valor={valor.transferencias} onChange={(transferencias) => mudar({ transferencias })} />
      </div>
    </div>
  );
}
