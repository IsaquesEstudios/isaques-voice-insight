import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { translateError } from "@/lib/error-messages";
import { DOCUMENTOS, formatarCampo, numeroBonito, pedidoNumero, TAMANHO_MAXIMO_DOCUMENTO } from "@/lib/voz-numero";
import { MENSALIDADE_NUMERO, moedaVoz } from "@/lib/voz-tarifas";
import { buscarNumeros, pedirNumero } from "@/lib/voz.functions";

const CAMPOS = [
  ["nome", "Nome completo do responsável", "name"], ["documento", "", "off"], ["telefone", "Telefone de contato com DDD", "tel"],
  ["cep", "CEP", "postal-code"], ["endereco", "Rua", "address-line1"], ["casa", "Número e complemento", "address-line2"], ["cidade", "Cidade", "address-level2"], ["uf", "Estado (UF)", "address-level1"],
] as const;

const EXEMPLOS: Partial<Record<string, string>> = { telefone: "(11) 98888-7777", cep: "00000-000", casa: "123, apto 4", uf: "SP" };

async function lerArquivo(arquivo: File) {
  const url = await new Promise<string>((ok, falha) => {
    const leitor = new FileReader();
    leitor.onload = () => ok(String(leitor.result));
    leitor.onerror = () => falha(new Error("Não foi possível ler o documento."));
    leitor.readAsDataURL(arquivo);
  });
  return url.slice(url.indexOf(",") + 1);
}

function EscolhaNumero({ numero, escolher }: { numero: string; escolher: (n: string) => void }) {
  const buscar = useServerFn(buscarNumeros);
  const [ddd, setDdd] = useState("");
  const q = useQuery({ queryKey: ["voz-numeros", ddd], queryFn: () => buscar({ data: ddd ? { ddd } : {} }), retry: false, staleTime: 60_000, placeholderData: (antes) => (antes ? { ...antes, numeros: [] } : undefined) });
  const numeros = q.data?.numeros ?? [];
  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium">1. Escolha o número</legend>
      <div className="space-y-2">
        <Label htmlFor="voz-ddd">DDD</Label>
        <Select value={ddd} onValueChange={(v) => { setDdd(v); escolher(""); }} disabled={!q.data}>
          <SelectTrigger id="voz-ddd"><SelectValue placeholder={q.isError ? "Indisponível agora" : q.data ? "Escolha o DDD" : "Consultando…"} /></SelectTrigger>
          <SelectContent>{(q.data?.ddds ?? []).map((d) => <SelectItem key={d} value={d}>DDD {d}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {q.isError ? <p role="alert" className="text-sm text-destructive">{translateError(q.error)}</p> : null}
      {ddd && q.isFetching ? <p role="status" className="text-sm text-muted-foreground">Buscando números no DDD {ddd}...</p> : null}
      {ddd && q.isSuccess && !q.isFetching && !numeros.length ? <p className="text-sm text-muted-foreground">Sem números neste DDD no momento. Escolha outro.</p> : null}
      {numeros.length ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {numeros.map((n) => <Button key={n} type="button" size="sm" variant={numero === n ? "default" : "outline"} aria-pressed={numero === n} onClick={() => escolher(n)}>{numeroBonito(n)}</Button>)}
        </div>
      ) : null}
    </fieldset>
  );
}

/** Compra de um número ou, com `corrigir`, reenvio dos documentos recusados do mesmo pedido. */
export function PedidoNumeroDialog({ aberto, fechar, disponivel, recarregar, corrigir }: {
  aberto: boolean; fechar: () => void; disponivel: number; recarregar: () => void; corrigir?: { id: string; numero: string; motivo: string | null } | undefined;
}) {
  const enviar = useServerFn(pedirNumero);
  const qc = useQueryClient();
  // O mesmo pedido reenviado não é cobrado duas vezes.
  const [novoId, setNovoId] = useState(() => crypto.randomUUID());
  const [numero, setNumero] = useState("");
  const [pessoa, setPessoa] = useState<"pf" | "pj">("pf");
  const [valores, setValores] = useState<Record<string, string>>({});
  const [arquivos, setArquivos] = useState<Record<string, File | undefined>>({});
  const [aceito, setAceito] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const mudar = (campo: string, valor: string) => setValores((v) => ({ ...v, [campo]: formatarCampo(campo, valor, pessoa) }));
  const semSaldo = !corrigir && disponivel < MENSALIDADE_NUMERO;

  const confirmar = async () => {
    setErro(null);
    setEnviando(true);
    try {
      const escolhidos = DOCUMENTOS[pessoa].flatMap(([t]) => (arquivos[t] ? [{ tipo: t, arquivo: arquivos[t]! }] : []));
      if (escolhidos.some((d) => d.arquivo.size > TAMANHO_MAXIMO_DOCUMENTO)) throw new Error("Cada documento pode ter até 3 MB.");
      const documentos = await Promise.all(escolhidos.map(async (d) => ({ tipo: d.tipo, mime: d.arquivo.type, base64: await lerArquivo(d.arquivo) })));
      const conferido = pedidoNumero.safeParse({ id: corrigir?.id ?? novoId, numero: corrigir?.numero ?? numero, pessoa, razaoSocial: valores["razaoSocial"] ?? "", aceito, documentos, ...Object.fromEntries(CAMPOS.map(([c]) => [c, valores[c] ?? ""])) });
      if (!conferido.success) throw new Error(conferido.error.issues[0]?.message ?? "Confira os dados.");
      const r = await enviar({ data: { ...conferido.data, corrigir: !!corrigir } });
      if (!r.ok) throw new Error(r.erro);
      toast.success(corrigir ? "Documentos enviados para nova análise." : "Pedido enviado. Avisamos no sino quando o número estiver pronto.");
      setNovoId(crypto.randomUUID()); setNumero(""); setValores({}); setArquivos({}); setAceito(false);
      await qc.invalidateQueries({ queryKey: ["situacao-voz"] });
      fechar();
    } catch (e) {
      setErro(translateError(e));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialog open={aberto} onOpenChange={(v) => { if (!v && !enviando) fechar(); }}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{corrigir ? "Enviar documentos de novo" : "Comprar número"}</DialogTitle>
          <DialogDescription>{corrigir ? corrigir.motivo ?? "Confira os dados e envie de novo, sem pagar outra vez." : `Número fixo por ${moedaVoz(MENSALIDADE_NUMERO)}/mês, registrado com os seus dados. Se o pedido for recusado, o valor volta para o saldo.`}</DialogDescription>
        </DialogHeader>
        <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void confirmar(); }}>
          {corrigir ? null : <EscolhaNumero numero={numero} escolher={setNumero} />}
          <fieldset className="space-y-4">
            <legend className="mb-3 text-sm font-medium">{corrigir ? "Dados do titular" : "2. Dados do titular"}</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="voz-pessoa">Titular</Label>
                <Select value={pessoa} onValueChange={(v) => { setPessoa(v as "pf" | "pj"); setValores((a) => ({ ...a, documento: "" })); }}>
                  <SelectTrigger id="voz-pessoa"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="pf">Pessoa física</SelectItem><SelectItem value="pj">Empresa</SelectItem></SelectContent>
                </Select>
              </div>
              {pessoa === "pj" ? (
                <div className="space-y-2">
                  <Label htmlFor="voz-razao">Razão social</Label>
                  <Input id="voz-razao" value={valores["razaoSocial"] ?? ""} onChange={(e) => mudar("razaoSocial", e.target.value)} />
                </div>
              ) : null}
              {CAMPOS.map(([campo, rotulo, auto]) => (
                <div key={campo} className="space-y-2">
                  <Label htmlFor={`voz-${campo}`}>{campo === "documento" ? (pessoa === "pf" ? "CPF" : "CNPJ") : rotulo}</Label>
                  <Input id={`voz-${campo}`} autoComplete={auto} inputMode={campo === "documento" || campo === "cep" ? "numeric" : campo === "telefone" ? "tel" : undefined} placeholder={campo === "documento" ? (pessoa === "pf" ? "000.000.000-00" : "00.000.000/0000-00") : EXEMPLOS[campo]} value={valores[campo] ?? ""} onChange={(e) => mudar(campo, e.target.value)} />
                </div>
              ))}
            </div>
          </fieldset>
          <fieldset className="space-y-4">
            <legend className="mb-3 text-sm font-medium">{corrigir ? "Documentos" : "3. Documentos"}</legend>
            {DOCUMENTOS[pessoa].map(([t, nome]) => (
              <div key={`${pessoa}-${t}`} className="space-y-2">
                <Label htmlFor={`voz-doc-${t}`}>{nome}</Label>
                <Input id={`voz-doc-${t}`} type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => setArquivos((a) => ({ ...a, [t]: e.target.files?.[0] }))} />
              </div>
            ))}
            <p className="text-xs text-muted-foreground">PDF, JPG ou PNG, até 3 MB cada, colorido e legível. O comprovante precisa mostrar nome, rua, número, CEP e cidade iguais aos informados acima. Os arquivos vão para a operadora e são apagados do painel.</p>
          </fieldset>
          <div className="flex items-start gap-2">
            <Checkbox id="voz-aceito" checked={aceito} onCheckedChange={(v) => setAceito(v === true)} />
            <Label htmlFor="voz-aceito" className="text-sm font-normal leading-snug">
              Autorizo o envio destes dados e documentos à operadora Telnyx, fora do Brasil, para registrar o número, e sou responsável pelas ligações feitas com ele. A mensalidade de {moedaVoz(MENSALIDADE_NUMERO)} sai do meu saldo: sem saldo, o número é suspenso após 7 dias e cancelado após 30.
            </Label>
          </div>
          {erro ? <p role="alert" className="text-sm text-destructive">{erro}</p> : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={fechar} disabled={enviando}>Cancelar</Button>
            {semSaldo
              ? <Button type="button" onClick={recarregar}>Recarregar saldo para comprar</Button>
              : <Button type="submit" disabled={enviando || (!corrigir && !numero)}>{enviando ? "Enviando..." : corrigir ? "Enviar de novo" : numero ? `Comprar ${numeroBonito(numero)}` : "Escolha um número"}</Button>}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
