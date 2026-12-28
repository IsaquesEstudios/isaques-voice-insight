import { useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { FileText, Loader2, PhoneCall, UploadCloud, X } from "lucide-react";
import Papa from "papaparse";
import { toast } from "sonner";

import { AndamentoIa } from "@/components/ligacao/andamento-ia";
import { EscolhaAgente, FORM_LIGACAO_IA, NumerosRedirecionamento, numerosEscritos } from "@/components/ligacao/ligacao-ia-form";
import { LINHAS_KEY } from "@/components/ligacao/linhas-sip-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { lerLeads, normalizarTelefone, type LeadCsv } from "@/lib/campanha-csv";
import { dataEHora, deBrasilia, ehNoite, HORA_MAXIMA, HORA_MINIMA, LIMITE_CONTATOS, paraBrasilia, pendenciaCampanha, prepararContatos, propositoAntigo, proximaManha, textosDoContato, type CampanhaParaEditar } from "@/lib/campanha-ia";
import { translateError } from "@/lib/error-messages";
import { criarCampanha, editarCampanha, fazerLigacao, listarLinhasSip } from "@/lib/ligacao.functions";
import { adicionalVoz, ENQUANTO_ATENDE, VOZ_DO_AGENTE } from "@/lib/ligacao-ia";
import { classificarNumero, HORAS_INCLUSAS, moedaVoz, TARIFA_LINHA_PROPRIA, TARIFAS } from "@/lib/voz-tarifas";
import { cn } from "@/lib/utils";

/** Quem não atende é chamado até 3 vezes ao todo. */
const TENTATIVAS = 3;

type Lista = { arquivo: string; campos: string[]; contatos: LeadCsv[]; ignorados: number };

function lerCsv(file: File): Promise<Lista> {
  return new Promise((resolve, reject) => {
    if (!file.name.toLowerCase().endsWith(".csv")) return reject(new Error("Envie um arquivo .csv. No Excel, use Salvar como e escolha CSV."));
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: ({ meta, data }) => {
        const r = lerLeads(meta.fields ?? [], data);
        if (!r.colunaTelefone) return reject(new Error("Não encontrei a coluna de telefone. Use um título como telefone, celular ou whatsapp."));
        if (!r.leads.length) return reject(new Error("Nenhum telefone válido encontrado na lista."));
        if (r.leads.length > LIMITE_CONTATOS) return reject(new Error(`A lista aceita até ${LIMITE_CONTATOS} contatos. Esta tem ${r.leads.length}.`));
        resolve({ arquivo: file.name, campos: r.campos, contatos: r.leads, ignorados: r.ignorados });
      },
      error: (e) => reject(new Error(`Não foi possível ler o arquivo: ${e.message}`)),
    });
  });
}

function Escolha({ id, titulo, valor, opcoes, onChange }: { id: string; titulo: string; valor: string; opcoes: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{titulo}</Label>
      <Select value={valor} onValueChange={onChange}>
        <SelectTrigger id={id}><SelectValue placeholder="Selecione" /></SelectTrigger>
        <SelectContent>{opcoes.map(([v, nome]) => <SelectItem key={v} value={v}>{nome}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );
}

/** Com `editar`, a lista fica como foi importada e o resto pode mudar. */
export function CampanhaIaForm({ editar, onSalva, onCancelar }: { editar?: CampanhaParaEditar; onSalva: (id: string) => void; onCancelar: () => void }) {
  const [nome, setNome] = useState(editar?.nome ?? "");
  const [linha, setLinha] = useState(editar?.id_configuracao_sip ?? "");
  const [lista, setLista] = useState<Lista | null>(editar ? { arquivo: "", campos: [...new Set(editar.contatos.flatMap((c) => Object.keys(c.campos)))], contatos: editar.contatos, ignorados: 0 } : null);
  const [lendo, setLendo] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const [ia, setIa] = useState(() => {
    const vazio = { ...FORM_LIGACAO_IA, ...VOZ_DO_AGENTE, sucesso: "", contexto: "", despedida: "", quando_transferir: "", enquanto_atende: "proximo" as keyof typeof ENQUANTO_ATENDE };
    if (!editar) return vazio;
    const { id_assistente = "", ...salvo } = propositoAntigo(editar.proposito);
    return { ...vazio, ...salvo, id_assistente };
  });
  const mudarIa = (m: Partial<typeof ia>) => setIa((a) => ({ ...a, ...m }));
  const [agendar, setAgendar] = useState(!!editar?.inicio);
  const [quando, setQuando] = useState(() => paraBrasilia(editar?.inicio ? new Date(editar.inicio) : proximaManha(new Date())));
  const [simultaneas, setSimultaneas] = useState(editar?.simultaneas ?? 2);
  const [meuNumero, setMeuNumero] = useState("");
  const [teste, setTeste] = useState<string | null>(null);
  const arquivo = useRef<HTMLInputElement>(null);

  const linhasQuery = useQuery({ queryKey: LINHAS_KEY, queryFn: () => listarLinhasSip(), retry: false });
  const linhas = linhasQuery.data?.ok ? linhasQuery.data.linhas : [];
  const linhaId = linha || linhas[0]?.id || "";
  const doPainel = linhas.find((l) => l.id === linhaId)?.do_painel;

  const receber = async (f: File | undefined) => {
    if (!f) return;
    setLendo(true);
    try { setLista(await lerCsv(f)); } catch (e) { toast.error((e as Error).message); } finally { setLendo(false); if (arquivo.current) arquivo.current.value = ""; }
  };

  const { id_assistente, ...textos } = ia;
  const numeros = numerosEscritos(ia.transferencias);
  const proposito = { ...textos, transferencias: numeros, ...(id_assistente ? { id_assistente } : {}) };
  const { prontos, fora, semCampo } = prepararContatos(ia, lista?.contatos ?? []);
  const deFora = [
    lista?.ignorados ? `${lista.ignorados} sem telefone válido ou repetidos` : "",
    fora ? `${fora} que não são telefones do Brasil` : "",
    semCampo ? `${semCampo} sem alguma coluna usada no texto` : "",
  ].filter(Boolean).join(", ");

  const pendenciaTexto = !lista ? "Importe a lista de contatos." : pendenciaCampanha(ia, lista.campos) || (editar && semCampo ? `${semCampo} contato(s) não têm uma das colunas usadas no texto.` : !prontos.length ? "Nenhum contato da lista pode ser chamado." : "");
  /** Depois da primeira ligação, o início não muda mais. */
  const mudaInicio = !editar?.comecou;
  const marcado = agendar ? deBrasilia(quando.data, quando.hora) : null;
  const deNoite = mudaInicio && (agendar ? !!marcado && ehNoite(marcado) : ehNoite(new Date()));
  const falta = !nome.trim() ? "Dê um nome à campanha." : !linhaId ? "Cadastre um número em Números." : pendenciaTexto || (!mudaInicio || !agendar ? "" : !marcado ? "Escolha a data e a hora de início." : marcado <= new Date() ? "Essa data e hora já passaram. Escolha outra ou use Agora." : "");
  /** O maior preço da lista: antes (0) ou depois (1) das horas incluídas. */
  const minuto = (faixa: 0 | 1) => Math.max(0, ...prontos.map((c) => { const t = classificarNumero(c.telefone); return t ? (doPainel ? TARIFAS[t] : TARIFA_LINHA_PROPRIA)[faixa] : 0; })) + adicionalVoz(ia.voz_id);

  const inicio = agendar ? (marcado?.toISOString() ?? "") : "agora";
  const salvar = useMutation({
    mutationFn: async () => {
      const dados = { nome, id_configuracao_sip: linhaId, proposito, simultaneas, tentativas: editar?.tentativas ?? TENTATIVAS };
      if (editar) {
        const r = await editarCampanha({ data: { ...dados, id: editar.id, ...(mudaInicio ? { inicio } : {}) } });
        return r.ok ? { ok: true as const, id: editar.id, aviso: "Campanha salva." } : r;
      }
      const r = await criarCampanha({ data: { ...dados, inicio, contatos: lista?.contatos ?? [] } });
      return r.ok ? { ok: true as const, id: r.id, aviso: agendar ? `Campanha agendada com ${r.contatos} contato(s).` : `Campanha iniciada com ${r.contatos} contato(s).` } : r;
    },
    onSuccess: (r) => {
      if (!r.ok) return void toast.error(r.erro);
      toast.success(r.aviso);
      onSalva(r.id);
    },
    onError: (e) => toast.error(translateError(e)),
  });

  const numeroTeste = normalizarTelefone(meuNumero);
  const testar = useMutation({
    mutationFn: () => fazerLigacao({ data: { ...proposito, ...textosDoContato(ia, prontos[0]!), telefone_destino: numeroTeste, id_configuracao_sip: linhaId } }),
    onSuccess: (r) => { if (!r.ok) toast.error(r.erro); else if (r.id) setTeste(r.id); },
    onError: (e) => toast.error(translateError(e)),
  });

  return (
    <div className="space-y-8">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="camp-nome">Nome da campanha</Label>
          <Input id="camp-nome" maxLength={100} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Confirmação de consultas de terça" />
        </div>
        <Escolha id="camp-linha" titulo="Número de origem" valor={linhaId} onChange={setLinha} opcoes={linhas.map((l) => [l.id, `${l.nome_identificacao} — ${l.telefone_associado}`])} />
      </div>

      <section className="space-y-3" aria-labelledby="camp-lista">
        <div>
          <h2 id="camp-lista" className="text-base font-semibold">Lista de contatos</h2>
          <p className="text-sm text-muted-foreground">{editar ? `A lista não muda. As alterações valem para ${editar.contatos.length} contato(s) que ainda faltam.` : "Arquivo .csv com uma coluna de telefone. As outras colunas, como nome e data, podem entrar no texto."}</p>
        </div>
        <input ref={arquivo} type="file" accept=".csv,text/csv" className="hidden" aria-label="Lista de contatos" onChange={(e) => void receber(e.target.files?.[0])} />
        {editar ? null : lista ? (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-border px-4 py-3">
            <div className="flex min-w-0 gap-3">
              <FileText className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{lista.arquivo}</p>
                <p className="text-sm text-muted-foreground">{prontos.length} contato(s) serão chamados.{deFora ? ` De fora: ${deFora}.` : ""}</p>
              </div>
            </div>
            <Button type="button" variant="ghost" size="icon" aria-label="Remover lista" onClick={() => setLista(null)}><X className="h-4 w-4" /></Button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => arquivo.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setArrastando(true); }}
            onDragLeave={() => setArrastando(false)}
            onDrop={(e) => { e.preventDefault(); setArrastando(false); void receber(e.dataTransfer.files?.[0]); }}
            className={cn("flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-sm text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", arrastando ? "border-primary bg-primary/5" : "border-border hover:border-primary/50")}
          >
            {lendo ? <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" /> : <UploadCloud className="h-5 w-5" />}
            {lendo ? "Lendo a lista" : "Arraste o arquivo ou clique para escolher"}
          </button>
        )}
      </section>

      <section className="space-y-4 border-t border-border pt-6" aria-labelledby="camp-missao-titulo">
        <div>
          <h2 id="camp-missao-titulo" className="text-base font-semibold">O que a IA vai fazer</h2>
          <p className="text-sm text-muted-foreground">Para mudar o texto em cada ligação, use {[...new Set(["nome", ...(lista?.campos ?? [])])].map((c) => `[${c}]`).join(" ")}.</p>
        </div>
        <EscolhaAgente valor={ia.id_assistente} onChange={(id_assistente) => mudarIa({ id_assistente })} />
        <div className="space-y-2">
          <Label htmlFor="camp-missao">Missão</Label>
          <Textarea id="camp-missao" rows={5} maxLength={4000} value={ia.objetivo} onChange={(e) => mudarIa({ objetivo: e.target.value })} placeholder="Convidar [nome] para conhecer o plano novo e tirar dúvidas. O plano custa R$ 99 por mês." />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="camp-abertura">Mensagem de início</Label>
            <Textarea id="camp-abertura" rows={3} maxLength={500} value={ia.saudacao} onChange={(e) => mudarIa({ saudacao: e.target.value })} placeholder="Oi, [nome]! Sou a assistente virtual da Clínica Sorriso." />
          </div>
          <div className="space-y-2">
            <Label htmlFor="camp-final">Mensagem de finalização (opcional)</Label>
            <Textarea id="camp-final" rows={3} maxLength={300} value={ia.despedida} onChange={(e) => mudarIa({ despedida: e.target.value })} placeholder="Obrigada pela atenção, [nome]. Até logo!" />
          </div>
        </div>
      </section>

      <section className="space-y-4 border-t border-border pt-6" aria-labelledby="camp-redirecionar">
        <div>
          <h2 id="camp-redirecionar" className="text-base font-semibold">Redirecionamento (opcional)</h2>
          <p className="text-sm text-muted-foreground">A IA chama o seu atendente para a mesma ligação e sai da conversa. A chamada para ele também é cobrada.</p>
        </div>
        <div className="grid gap-5 lg:grid-cols-2">
          <NumerosRedirecionamento varios valor={ia.transferencias} onChange={(transferencias) => mudarIa({ transferencias })} />
          <div className="space-y-2">
            <Label htmlFor="camp-quando-transferir">Redirecionar quando (opcional)</Label>
            <Textarea id="camp-quando-transferir" rows={3} maxLength={500} value={ia.quando_transferir} onChange={(e) => mudarIa({ quando_transferir: e.target.value })} placeholder="A pessoa quiser contratar." aria-describedby="camp-quando-ajuda" />
            <p id="camp-quando-ajuda" className="text-sm text-muted-foreground">Se a pessoa pedir para falar com alguém, a IA sempre redireciona.</p>
          </div>
        </div>
        {numeros.length ? (
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Enquanto um atendente estiver em conversa</legend>
            {numeros.length > 1 ? (
              <div className="flex flex-wrap gap-2">
                {(Object.entries(ENQUANTO_ATENDE) as [keyof typeof ENQUANTO_ATENDE, string][]).map(([id, titulo]) => (
                  <Button key={id} type="button" variant={ia.enquanto_atende === id ? "default" : "outline"} aria-pressed={ia.enquanto_atende === id} onClick={() => mudarIa({ enquanto_atende: id })}>{titulo}</Button>
                ))}
              </div>
            ) : null}
            <p className="max-w-prose text-sm text-muted-foreground" aria-live="polite">
              {numeros.length === 1 ? "A lista para e continua sozinha quando a conversa acabar. Com mais de um número, dá para seguir ligando."
                : ia.enquanto_atende === "pausar" ? "A lista para e continua sozinha quando a conversa acabar."
                  : "A lista segue e a próxima pessoa vai para outro número. Só para se todos estiverem em conversa."}
            </p>
          </fieldset>
        ) : null}
      </section>

      <section className="space-y-4 border-t border-border pt-6" aria-labelledby="camp-quando">
        <div>
          <h2 id="camp-quando" className="text-base font-semibold">Quando ligar</h2>
          <p className="text-sm text-muted-foreground">Horário de Brasília. Quem não atender é chamado de novo 2 horas depois, até {editar?.tentativas ?? TENTATIVAS} vezes ao todo. Das {HORA_MAXIMA}h às {HORA_MINIMA}h as ligações param e continuam de manhã.</p>
        </div>
        {mudaInicio ? (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Início">
              <Button type="button" variant={agendar ? "outline" : "default"} aria-pressed={!agendar} onClick={() => setAgendar(false)}>Agora</Button>
              <Button type="button" variant={agendar ? "default" : "outline"} aria-pressed={agendar} onClick={() => setAgendar(true)}>Agendar</Button>
            </div>
            {agendar ? (
              <div className="grid max-w-md grid-cols-[1.3fr_1fr] gap-3 sm:gap-4">
                <div className="space-y-2">
                  <Label htmlFor="camp-data">Data</Label>
                  <Input id="camp-data" type="date" className="px-2 sm:px-3" min={paraBrasilia(new Date()).data} value={quando.data} onChange={(e) => setQuando({ ...quando, data: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="camp-hora">Hora de início</Label>
                  <Input id="camp-hora" type="time" value={quando.hora} onChange={(e) => setQuando({ ...quando, hora: e.target.value })} />
                </div>
              </div>
            ) : null}
            {deNoite ? <p role="status" className="text-sm font-medium">{agendar ? "Esse horário é de noite" : "Já é de noite"}. A primeira ligação sai mesmo assim, para toda a lista.</p> : null}
          </div>
        ) : <p className="text-sm">A campanha já começou a ligar, então o início não muda mais.</p>}
        <div className="grid max-w-md grid-cols-2 gap-4">
          <Escolha id="camp-simultaneas" titulo="Ao mesmo tempo" valor={String(simultaneas)} onChange={(v) => setSimultaneas(Number(v))} opcoes={[["1", "1 ligação"], ["2", "2 ligações"]]} />
        </div>
      </section>

      <section className="space-y-3 border-t border-border pt-6" aria-labelledby="camp-teste">
        <div>
          <h2 id="camp-teste" className="text-base font-semibold">Testar antes (opcional)</h2>
          <p className="text-sm text-muted-foreground">{prontos[0] ? `A IA liga para você como se fosse ${prontos[0].nome}. O teste é cobrado como uma ligação comum.` : "Depois de importar a lista e escrever a missão, a IA pode ligar para você."}</p>
        </div>
        {teste ? <AndamentoIa key={teste} id={teste} para={numeroTeste} onNova={() => setTeste(null)} /> : (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input aria-label="Seu número" inputMode="tel" className="sm:max-w-64" value={meuNumero} onChange={(e) => setMeuNumero(e.target.value)} placeholder="11 99999-9999" />
            <Button type="button" variant="outline" disabled={!!pendenciaTexto || !linhaId || !classificarNumero(numeroTeste) || testar.isPending} onClick={() => testar.mutate()}>
              {testar.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PhoneCall className="mr-2 h-4 w-4" />}Testar no meu número
            </Button>
          </div>
        )}
      </section>

      <div className="space-y-2 border-t border-border pt-6">
        <div className="flex flex-wrap gap-2">
          <Button size="lg" disabled={!!falta || salvar.isPending} onClick={() => salvar.mutate()}>{salvar.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}{editar ? (editar.status === "ativa" && mudaInicio && !agendar ? "Salvar e ligar agora" : "Salvar alterações") : agendar ? "Agendar campanha" : "Ligar agora"}</Button>
          <Button size="lg" variant="ghost" onClick={onCancelar}>Cancelar</Button>
        </div>
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {falta || `${agendar && marcado ? `Começa ${dataEHora(marcado.toISOString())}. ` : ""}Até ${moedaVoz(minuto(0))} por minuto iniciado, só de quem atender. Com 1 minuto de conversa por contato, o total dá até ${moedaVoz(minuto(0) * prontos.length)}. Depois de ${HORAS_INCLUSAS}h no mês, o minuto vai a ${moedaVoz(minuto(1))}.`}
        </p>
      </div>
    </div>
  );
}
