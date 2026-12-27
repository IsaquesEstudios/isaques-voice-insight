import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { EmbeddedCheckout, EmbeddedCheckoutProvider } from "@stripe/react-stripe-js";
import { Check, Phone, QrCode } from "lucide-react";
import { toast } from "sonner";

import { StripeEmbeddedCheckout } from "@/components/StripeEmbeddedCheckout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { moedaExtra } from "@/lib/contas-extras";
import type { PreviaPlanoVoz } from "@/lib/contas-extras.server";
import { translateError } from "@/lib/error-messages";
import { PLANO_VOZ, RECURSOS_VOZ, valorPlano } from "@/lib/planos";
import { getStripe, getStripeEnvironment } from "@/lib/stripe";
import { HORAS_INCLUSAS, horasTexto, moedaVoz, REAL, RECARGA_MAXIMA, RECARGA_MINIMA, SALDO_BAIXO, TARIFA_LINHA_PROPRIA, TARIFAS } from "@/lib/voz-tarifas";
import { GRUPOS_VOZ } from "@/lib/vozes-atendente";
import { consultarPlanoVoz, contratarPlanoVoz, criarRecargaPix, definirLimiteDiario, situacaoVoz, type NumeroVoz, type SituacaoVoz } from "@/lib/voz.functions";


function OfertaPlano({ temAssinatura }: { temAssinatura: boolean }) {
  const consultar = useServerFn(consultarPlanoVoz);
  const contratar = useServerFn(contratarPlanoVoz);
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [previa, setPrevia] = useState<PreviaPlanoVoz | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const abrir = async () => {
    setAberto(true); setPrevia(null); setErro(null);
    if (!temAssinatura) return;
    setOcupado(true);
    try { setPrevia(await consultar({ data: { environment: getStripeEnvironment() } })); }
    catch (e) { setErro(translateError(e)); }
    finally { setOcupado(false); }
  };
  const confirmar = async () => {
    if (!previa || ocupado) return;
    setOcupado(true);
    try {
      await contratar({ data: { token: previa.token } });
      toast.success("Plano alterado. As ligações são liberadas em alguns segundos.");
      setAberto(false);
      // A Stripe avisa o servidor logo depois da confirmação.
      setTimeout(() => void qc.invalidateQueries(), 4000);
    } catch (e) { setErro(translateError(e)); }
    finally { setOcupado(false); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-background/40 p-4">
        <div>
          <p className="text-sm font-medium">Plano Omniasyn Voz</p>
          <p className="mt-1 text-xs text-muted-foreground">{moedaVoz(valorPlano(PLANO_VOZ) * REAL)} por mês, mais os minutos usados</p>
        </div>
        <Button onClick={() => void abrir()}><Phone />{temAssinatura ? "Mudar para este plano" : "Assinar com ligações"}</Button>
      </div>
      <ul className="space-y-2">
        {RECURSOS_VOZ.map((r) => <li key={r} className="flex items-start gap-2 text-sm"><Check className="mt-0.5 h-4 w-4 shrink-0 text-success" /><span>{r}</span></li>)}
      </ul>
      <Dialog open={aberto} onOpenChange={(v) => { if (!ocupado) setAberto(v); }}>
        <DialogContent className={temAssinatura ? "max-w-md" : "max-h-[90vh] max-w-3xl overflow-y-auto"}>
          <DialogHeader>
            <DialogTitle>{temAssinatura ? "Mudar para o Plano Omniasyn Voz" : "Assinar o Plano Omniasyn Voz"}</DialogTitle>
            <DialogDescription>{temAssinatura ? "Seus adicionais e configurações continuam iguais." : "Complete o pagamento com segurança."}</DialogDescription>
          </DialogHeader>
          {!temAssinatura ? <StripeEmbeddedCheckout priceId={PLANO_VOZ} returnUrl={`${window.location.origin}/cobranca?checkout=ok`} /> : (
            <div className="space-y-4" aria-live="polite">
              {!previa && !erro ? <p role="status" className="text-sm">Consultando os valores...</p> : null}
              {previa ? (
                <dl className="space-y-2 text-sm">
                  <div className="flex justify-between"><dt>Valor mensal atual</dt><dd>{moedaExtra(previa.atualCentavos)}</dd></div>
                  <div className="flex justify-between font-semibold"><dt>Novo valor mensal</dt><dd>{moedaExtra(previa.novoCentavos)}</dd></div>
                  <div className="flex justify-between"><dt>Cobrança hoje</dt><dd>{moedaExtra(previa.hojeCentavos)}</dd></div>
                  <p className="text-xs text-muted-foreground">{previa.testeGratis ? "Nenhuma cobrança durante o teste grátis." : "O valor de hoje é a diferença proporcional até a próxima renovação."}</p>
                </dl>
              ) : null}
              {erro ? <p role="alert" className="text-sm text-destructive">{erro}</p> : null}
              <div className="flex justify-end gap-2">
                <Button variant="outline" disabled={ocupado} onClick={() => setAberto(false)}>Cancelar</Button>
                {previa ? <Button disabled={ocupado || !!erro} onClick={() => void confirmar()}>{ocupado ? "Confirmando..." : `Confirmar ${moedaExtra(previa.novoCentavos)}/mês`}</Button> : null}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PagamentoPix({ reais }: { reais: number }) {
  const criar = useServerFn(criarRecargaPix);
  const [erro, setErro] = useState<string | null>(null);
  const fetchClientSecret = useCallback(async () => {
    try {
      const r = await criar({ data: { reais, returnUrl: `${window.location.origin}/cobranca?recarga=ok`, environment: getStripeEnvironment() } });
      if ("error" in r) throw new Error(r.error);
      return r.clientSecret;
    } catch (e) { setErro(translateError(e)); throw e; }
  }, [criar, reais]);
  if (erro) return <p role="alert" className="text-sm text-destructive">{erro}</p>;
  return <EmbeddedCheckoutProvider stripe={getStripe()} options={{ fetchClientSecret }}><EmbeddedCheckout /></EmbeddedCheckoutProvider>;
}

export function RecargaDialog({ aberto, fechar }: { aberto: boolean; fechar: () => void }) {
  const [valor, setValor] = useState("50");
  const [pagar, setPagar] = useState<number | null>(null);
  const reais = Number(valor);
  const valido = Number.isInteger(reais) && reais >= RECARGA_MINIMA && reais <= RECARGA_MAXIMA;
  const sair = () => { setPagar(null); fechar(); };
  return (
    <Dialog open={aberto} onOpenChange={(v) => { if (!v) sair(); }}>
      <DialogContent className={pagar ? "max-h-[90vh] max-w-3xl overflow-y-auto" : "max-w-md"}>
        <DialogHeader>
          <DialogTitle>Recarregar por Pix</DialogTitle>
          <DialogDescription>O saldo entra assim que o pagamento é confirmado e não vence.</DialogDescription>
        </DialogHeader>
        {pagar ? <PagamentoPix reais={pagar} /> : (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (valido) setPagar(reais); }}>
            <div className="grid grid-cols-4 gap-2">
              {[20, 50, 100, 200].map((v) => <Button key={v} type="button" variant={reais === v ? "default" : "outline"} aria-pressed={reais === v} onClick={() => setValor(String(v))}>R$ {v}</Button>)}
            </div>
            <div className="space-y-2">
              <Label htmlFor="voz-recarga">Outro valor em reais</Label>
              <Input id="voz-recarga" inputMode="numeric" value={valor} onChange={(e) => setValor(e.target.value.replace(/\D/g, ""))} aria-describedby="voz-recarga-ajuda" />
              <p id="voz-recarga-ajuda" className={valido ? "text-xs text-muted-foreground" : "text-xs text-destructive"}>De R$ {RECARGA_MINIMA} a R$ {RECARGA_MAXIMA}, sem centavos.</p>
            </div>
            <Button type="submit" className="w-full" disabled={!valido}><QrCode />Gerar Pix</Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function LimiteDiario({ atual }: { atual: number }) {
  const salvar = useServerFn(definirLimiteDiario);
  const qc = useQueryClient();
  const [valor, setValor] = useState(String(Math.round(atual / REAL)));
  const [salvando, setSalvando] = useState(false);
  const reais = Number(valor);
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => {
      e.preventDefault();
      setSalvando(true);
      salvar({ data: { reais } }).then(() => { toast.success("Limite diário salvo."); return qc.invalidateQueries({ queryKey: ["situacao-voz"] }); })
        .catch((x) => toast.error(translateError(x))).finally(() => setSalvando(false));
    }}>
      <div className="space-y-2">
        <Label htmlFor="voz-limite">Limite de gasto por dia (R$)</Label>
        <Input id="voz-limite" className="w-40" inputMode="numeric" value={valor} onChange={(e) => setValor(e.target.value.replace(/\D/g, ""))} />
      </div>
      <Button type="submit" variant="outline" disabled={salvando || !(reais >= 1 && reais <= 5000)}>Salvar limite</Button>
    </form>
  );
}

function PainelVoz({ s }: { s: Extract<SituacaoVoz, { ativa: true }> }) {
  const [recarga, setRecarga] = useState(false);
  const usado = Math.min(100, (s.segundosMes / (HORAS_INCLUSAS * 3600)) * 100);
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-3 rounded-lg border border-border bg-background/40 p-4">
          <p className="text-xs text-muted-foreground">Saldo para ligações</p>
          <p className="text-2xl font-bold">{moedaVoz(s.saldo)}</p>
          {s.isento ? <p className="text-xs text-muted-foreground">Conta sem cobrança por minuto.</p>
            : s.saldo < SALDO_BAIXO ? <p role="status" className="text-xs text-warning">Saldo baixo. Sem saldo, as ligações são encerradas.</p>
              : <p className="text-xs text-muted-foreground">Gasto hoje: {moedaVoz(s.gastoHoje)}</p>}
          <Button onClick={() => setRecarga(true)}><QrCode />Recarregar por Pix</Button>
        </div>
        <div className="space-y-3 rounded-lg border border-border bg-background/40 p-4">
          <p className="text-xs text-muted-foreground">Horas de ligação neste mês</p>
          <p className="text-2xl font-bold">{horasTexto(s.segundosMes)} <span className="text-sm font-normal text-muted-foreground">de {HORAS_INCLUSAS}h</span></p>
          <Progress value={usado} aria-label="Horas usadas no mês" />
          <p className="text-xs text-muted-foreground">{usado >= 100 ? "As horas com tarifa reduzida acabaram. As ligações seguem na tarifa normal até o fim do mês." : usado >= 80 ? "Você já usou mais de 80% das horas com tarifa reduzida." : "Depois disso, vale a tarifa normal."}</p>
        </div>
      </div>

      <section className="space-y-2" aria-label="Tarifas">
        <h3 className="text-sm font-semibold">Preço por minuto</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-border text-left text-xs text-muted-foreground"><th className="py-2 font-medium">Ligação</th><th className="py-2 font-medium">Até {HORAS_INCLUSAS}h no mês</th><th className="py-2 font-medium">Depois</th></tr></thead>
            <tbody>
              {([["celular", "Para celular"], ["fixo", "Para fixo"], ["receber", "Recebida"]] as const).map(([t, nome]) => (
                <tr key={t} className="border-b border-border"><td className="py-2">{nome}</td><td className="py-2">{moedaVoz(TARIFAS[t][0])}</td><td className="py-2">{moedaVoz(TARIFAS[t][1])}</td></tr>
              ))}
              {Object.values(GRUPOS_VOZ).map((g) => (
                <tr key={g.nome} className="border-b border-border"><td className="py-2">Recebida pela Recepcionista IA, vozes {g.nome.toLowerCase()}</td><td className="py-2">{moedaVoz(g.preco)}</td><td className="py-2">{moedaVoz(g.preco)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">Cobrado por minuto iniciado, só quando a ligação é atendida. Ligações para outros países são bloqueadas. Se você usa uma linha própria, os minutos dela são cobrados pela sua operadora e, depois das {HORAS_INCLUSAS}h, o uso do sistema custa {moedaVoz(TARIFA_LINHA_PROPRIA[1])} por minuto. Ligações atendidas pela Recepcionista IA pagam o preço da voz também na linha própria.</p>
      </section>

      <LimiteDiario key={s.limiteDiario} atual={s.limiteDiario} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">{s.numeros.filter((n) => n.status === "ativo").length || "Nenhum"} número(s) ativo(s)</p>
        <Button asChild variant="outline"><Link to="/ligacao-numeros"><Phone />Gerenciar números</Link></Button>
      </div>

      <section className="space-y-2" aria-label="Extrato">
        <h3 className="text-sm font-semibold">Extrato</h3>
        {s.extrato.length ? (
          <ul className="max-h-80 divide-y divide-border overflow-y-auto text-sm">
            {s.extrato.map((l) => (
              <li key={l.id} className="flex justify-between gap-4 py-2">
                <span className="min-w-0"><span className="block truncate">{l.descricao}</span><span className="text-xs text-muted-foreground">{new Date(l.criado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span></span>
                <span className={l.valor > 0 ? "shrink-0 text-success" : "shrink-0"}>{l.valor > 0 ? "+" : ""}{moedaVoz(l.valor)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">Nenhum lançamento ainda.</p>}
      </section>

      <RecargaDialog aberto={recarga} fechar={() => setRecarga(false)} />
    </div>
  );
}

/** Aparece em Cobrança só depois que o plano de voz é ativado no servidor. */
export function VozSection({ temAssinatura }: { temAssinatura: boolean }) {
  const fn = useServerFn(situacaoVoz);
  const [voltouDoPix] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("recarga") === "ok");
  const [desde] = useState(() => Date.now());
  const q = useQuery({
    queryKey: ["situacao-voz"], queryFn: () => fn(), retry: false,
    // Depois do Pix, consulta por até 2 minutos até o saldo entrar.
    refetchInterval: () => (voltouDoPix && Date.now() - desde < 120_000 ? 3000 : 60_000),
  });
  const saldoInicial = useRef<number | null>(null);
  const saldo = q.data?.ativa ? q.data.saldo : null;
  useEffect(() => {
    if (saldo === null) return;
    if (saldoInicial.current !== null && saldo > saldoInicial.current) toast.success("Recarga confirmada. Seu saldo foi atualizado.");
    saldoInicial.current = saldo;
  }, [saldo]);

  if (!q.data?.ativa) return q.isError ? <p role="alert" className="text-sm text-destructive">{translateError(q.error)}</p> : null;
  return (
    <Card className="border-border bg-card/20 backdrop-blur-2xl">
      <CardHeader><CardTitle className="text-base font-semibold">Ligações</CardTitle></CardHeader>
      <CardContent>{q.data.plano || q.data.isento ? <PainelVoz s={q.data} /> : <OfertaPlano temAssinatura={temAssinatura} />}</CardContent>
    </Card>
  );
}
