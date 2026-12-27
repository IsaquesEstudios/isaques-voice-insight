import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { toast } from "sonner";

import { EscolhaVoz } from "@/components/voz/escolha-voz";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { adicionalVoz, faltaCompletar, JEITOS, MODELOS_LIGACAO, VELOCIDADES, type Jeito, type Velocidade } from "@/lib/ligacao-ia";
import { marcadoresSemColuna } from "@/lib/campanha-ia";
import { VOZ_PADRAO, vozDoAtendente } from "@/lib/vozes-atendente";
import { listWhatsappAiAgents } from "@/lib/whatsapp-ai.functions";

export type FormLigacaoIa = {
  nome: string; objetivo: string; sucesso: string; contexto: string; saudacao: string;
  voz_id: string; velocidade: Velocidade; jeito: Jeito; transferencia: string; id_assistente: string;
};
export const FORM_LIGACAO_IA: FormLigacaoIa = {
  nome: "", objetivo: "", sucesso: "", contexto: "", saudacao: "", voz_id: VOZ_PADRAO, velocidade: "normal", jeito: "acolhedor", transferencia: "", id_assistente: "",
};
const SEM_ASSISTENTE = "nenhum";

/** O que ainda falta para poder ligar, em uma frase. Vazio = pronto. Na campanha, [coluna] da lista é permitido. */
export function pendenciaIa(f: FormLigacaoIa, colunas?: string[]) {
  if (!f.objetivo.trim()) return "Escreva o objetivo da ligação.";
  if (!f.saudacao.trim()) return "Escreva a primeira fala.";
  const falta = colunas ? marcadoresSemColuna(f, colunas).map((c) => `[${c}]`) : faltaCompletar(f.objetivo, f.sucesso, f.contexto, f.saudacao);
  if (falta.length) return colunas ? `Não há coluna ${falta.join(", ")} na lista. Troque pelo texto certo.` : `Complete ${falta.join(", ")} no texto.`;
  if (f.transferencia.trim() && !/^\+[1-9]\d{7,14}$/.test(f.transferencia.trim())) return "O número de transferência precisa ser como +5511999999999.";
  return "";
}

function Opcoes<T extends string>({ titulo, opcoes, valor, onChange }: { titulo: string; opcoes: Record<T, string>; valor: T; onChange: (v: T) => void }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{titulo}</legend>
      <div className="flex flex-wrap gap-2">
        {(Object.entries(opcoes) as [T, string][]).map(([id, nome]) => (
          <Button key={id} type="button" size="sm" variant={valor === id ? "default" : "outline"} aria-pressed={valor === id} onClick={() => onChange(id)}>{nome}</Button>
        ))}
      </div>
    </fieldset>
  );
}

/** Propósito da ligação feita pela IA: por que ligar, quando deu certo, o que ela sabe e como fala. */
export function LigacaoIaForm({ valor, onChange, colunas }: { valor: FormLigacaoIa; onChange: (f: FormLigacaoIa) => void; colunas?: string[] }) {
  const mudar = (m: Partial<FormLigacaoIa>) => onChange({ ...valor, ...m });
  const assistentesQuery = useQuery({ queryKey: ["whatsapp-ai-agents"], queryFn: () => listWhatsappAiAgents() });
  const assistentes = (assistentesQuery.data ?? []) as { id: string; name: string }[];

  const usarModelo = (m: (typeof MODELOS_LIGACAO)[number]) => {
    const antes = valor;
    const { objetivo, sucesso, contexto, saudacao } = m;
    mudar({ objetivo, sucesso, contexto, saudacao });
    const proprio = antes.objetivo.trim() && !MODELOS_LIGACAO.some((x) => x.objetivo === antes.objetivo && x.saudacao === antes.saudacao && x.contexto === antes.contexto);
    if (proprio) toast("O modelo substituiu o seu texto.", { action: { label: "Desfazer", onClick: () => onChange(antes) } });
  };

  return (
    <div className="space-y-6">
      <section className="space-y-4" aria-labelledby="proposito-titulo">
        <div>
          <h2 id="proposito-titulo" className="text-base font-semibold">Propósito da ligação</h2>
          <p className="text-sm text-muted-foreground">
            {colunas
              ? <>Vale para a lista toda. Escreva o nome de uma coluna entre colchetes e ele muda para cada contato{colunas.length ? <>: <span className="font-medium text-foreground">{[...new Set(["nome", ...colunas])].map((c) => `[${c}]`).join(" ")}</span></> : ", como [nome]"}.</>
              : "Comece por um modelo ou escreva do zero. Onde estiver [nome], entra o nome da pessoa."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Modelos de propósito">
          {MODELOS_LIGACAO.map((m) => <Button key={m.id} type="button" size="sm" variant="outline" onClick={() => usarModelo(m)}>{m.nome}</Button>)}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="ia-objetivo">Objetivo</Label>
            <Textarea id="ia-objetivo" rows={3} maxLength={1000} value={valor.objetivo} onChange={(e) => mudar({ objetivo: e.target.value })} placeholder="Confirmar com [nome] a consulta de terça, às 14h30." />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ia-sucesso">Deu certo se</Label>
            <Textarea id="ia-sucesso" rows={3} maxLength={500} value={valor.sucesso} onChange={(e) => mudar({ sucesso: e.target.value })} placeholder="A pessoa confirmou ou escolheu outro horário." />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ia-contexto">O que ela precisa saber (opcional)</Label>
            <Textarea id="ia-contexto" rows={4} maxLength={4000} value={valor.contexto} onChange={(e) => mudar({ contexto: e.target.value })} placeholder="Endereço, preços, horários livres e regras." />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ia-saudacao">Primeira fala</Label>
            <Textarea id="ia-saudacao" rows={4} maxLength={500} value={valor.saudacao} onChange={(e) => mudar({ saudacao: e.target.value })} placeholder="Oi, [nome]! Sou a assistente virtual da Clínica Sorriso." aria-describedby="ia-saudacao-ajuda" />
            <p id="ia-saudacao-ajuda" className="text-xs text-muted-foreground">Diga quem está ligando e que é uma assistente virtual.</p>
          </div>
        </div>
      </section>

      <Collapsible className="rounded-xl border border-border">
        <CollapsibleTrigger className="group flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left transition-colors hover:bg-foreground/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="min-w-0">
            <span className="block text-sm font-semibold">Voz e jeito de falar</span>
            <span className="block text-sm text-muted-foreground">{vozDoAtendente(valor.voz_id).nome}, velocidade {VELOCIDADES[valor.velocidade].toLowerCase()}, {JEITOS[valor.jeito].toLowerCase()}</span>
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none" />
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-5 px-4 pb-4 pt-2">
          <div className="grid gap-5 sm:grid-cols-2">
            <Opcoes titulo="Velocidade" opcoes={VELOCIDADES} valor={valor.velocidade} onChange={(velocidade) => mudar({ velocidade })} />
            <Opcoes titulo="Jeito de falar" opcoes={JEITOS} valor={valor.jeito} onChange={(jeito) => mudar({ jeito })} />
          </div>
          <EscolhaVoz valor={valor.voz_id} salva={null} onChange={(voz_id) => mudar({ voz_id })} preco={adicionalVoz} unidade="a mais por minuto" nota="Este valor soma com a tarifa da ligação. A amostra toca na velocidade normal." />
        </CollapsibleContent>
      </Collapsible>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="ia-transferencia">Transferir para (opcional)</Label>
          <Input id="ia-transferencia" inputMode="tel" maxLength={16} value={valor.transferencia} onChange={(e) => mudar({ transferencia: e.target.value.replace(/[^\d+]/g, "") })} placeholder="+5511999999999" aria-describedby="ia-transferencia-ajuda" />
          <p id="ia-transferencia-ajuda" className="text-xs text-muted-foreground">Usado quando a pessoa pedir para falar com alguém.</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="ia-assistente">Usar o conhecimento de um assistente (opcional)</Label>
          <Select value={valor.id_assistente || SEM_ASSISTENTE} onValueChange={(v) => mudar({ id_assistente: v === SEM_ASSISTENTE ? "" : v })}>
            <SelectTrigger id="ia-assistente"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={SEM_ASSISTENTE}>Nenhum</SelectItem>
              {assistentes.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
            </SelectContent>
          </Select>
          {!assistentesQuery.isLoading && !assistentes.length ? <p className="text-xs text-muted-foreground">Nenhum criado ainda. <Link to="/assistentes" className="font-medium text-primary underline-offset-4 hover:underline">Criar assistente</Link></p> : null}
        </div>
      </div>
    </div>
  );
}
