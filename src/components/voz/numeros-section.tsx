import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Phone, Plus } from "lucide-react";
import { toast } from "sonner";

import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PedidoNumeroDialog } from "@/components/voz/pedido-numero";
import { RecargaDialog } from "@/components/voz/voz-section";
import { useMeuAcesso } from "@/hooks/use-meu-acesso";
import { translateError } from "@/lib/error-messages";
import { numeroBonito } from "@/lib/voz-numero";
import { MENSALIDADE_NUMERO, moedaVoz } from "@/lib/voz-tarifas";
import { cancelarNumero, situacaoVoz, type NumeroVoz, type SituacaoVoz } from "@/lib/voz.functions";

const SITUACAO: Record<NumeroVoz["status"], [string, "default" | "secondary" | "destructive" | "outline"]> = {
  em_analise: ["Em análise", "secondary"], correcao: ["Precisa de correção", "destructive"], ativo: ["Ativo", "default"],
  suspenso: ["Suspenso", "destructive"], recusado: ["Recusado", "outline"], cancelado: ["Cancelado", "outline"],
};
const dataBr = (v: string) => new Date(v).toLocaleDateString("pt-BR");

function detalhe(n: NumeroVoz) {
  if (n.motivo) return n.motivo;
  if (n.status === "em_analise") return `A operadora está conferindo os documentos. Se este número já tiver sido vendido, vem outro do DDD ${n.ddd}.`;
  if (n.cancelar && n.pago_ate) return `Será cancelado em ${dataBr(n.pago_ate)}. Até lá, funciona normalmente.`;
  if (n.status === "suspenso") return "Mensalidade em aberto. Recarregue o saldo para voltar a usar.";
  return n.pago_ate ? `${moedaVoz(n.mensal)}/mês · pago até ${dataBr(n.pago_ate)}` : `${moedaVoz(n.mensal)}/mês`;
}

function LinhaNumero({ n, titular, corrigir }: { n: NumeroVoz; titular: boolean; corrigir: () => void }) {
  const cancelar = useServerFn(cancelarNumero);
  const qc = useQueryClient();
  const [confirmar, setConfirmar] = useState(false);
  const mudar = useMutation({
    mutationFn: (v: boolean) => cancelar({ data: { id: n.id, cancelar: v } }),
    onSuccess: (_, v) => { toast.success(v ? "Cancelamento agendado." : "Cancelamento desfeito."); void qc.invalidateQueries({ queryKey: ["situacao-voz"] }); },
    onError: (e) => toast.error(translateError(e)),
  });
  const emUso = n.status === "ativo" || n.status === "suspenso";
  const [rotulo, cor] = SITUACAO[n.status];
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-4">
      <div className="min-w-0 flex-1 basis-64">
        <div className="flex flex-wrap items-center gap-2 text-sm font-medium">{numeroBonito(n.numero ?? n.escolhido ?? `DDD ${n.ddd}`)}<Badge variant={cor}>{rotulo}</Badge></div>
        <p className="mt-1 text-xs text-muted-foreground">{detalhe(n)}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {n.status === "ativo" ? <><Button asChild size="sm" variant="outline"><Link to="/ligacao">Ligar</Link></Button><Button asChild size="sm" variant="outline"><Link to="/atendente-ia">Configurar atendimento</Link></Button></> : null}
        {titular && n.status === "correcao" ? <Button size="sm" onClick={corrigir}>Enviar documentos de novo</Button> : null}
        {titular && emUso ? (n.cancelar
          ? <Button size="sm" variant="outline" disabled={mudar.isPending} onClick={() => mudar.mutate(false)}>Manter número</Button>
          : <Button size="sm" variant="ghost" disabled={mudar.isPending} onClick={() => setConfirmar(true)}>Cancelar</Button>) : null}
      </div>
      <AlertDialog open={confirmar} onOpenChange={setConfirmar}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancelar {numeroBonito(n.numero ?? "")}?</AlertDialogTitle>
            <AlertDialogDescription>Ele funciona até o fim do período pago{n.pago_ate ? ` (${dataBr(n.pago_ate)})` : ""}. Depois volta para a operadora e não dá para recuperar o mesmo número.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Voltar</AlertDialogCancel><AlertDialogAction onClick={() => mudar.mutate(true)}>Cancelar número</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}

function Operadora({ o }: { o: NonNullable<Extract<SituacaoVoz, { ativa: true }>["operadora"]> }) {
  return (
    <Card className="border-border bg-card/20 backdrop-blur-2xl">
      <CardHeader><CardTitle className="text-base">Operadora (só você vê)</CardTitle><CardDescription>Saldo na Telnyx: {o.saldo === null ? "ainda não consultado" : o.saldo.toLocaleString("pt-BR", { style: "currency", currency: "USD" })}</CardDescription></CardHeader>
      <CardContent>
        {o.parados.length ? (
          <ul className="divide-y divide-border text-sm">
            {o.parados.map((p) => <li key={p.id} className="py-2"><span className="font-medium">Pedido DDD {p.ddd} · {dataBr(p.criado_em)}</span><span className="block break-words text-xs text-muted-foreground">{p.falha}</span></li>)}
          </ul>
        ) : <p className="text-sm text-muted-foreground">Nenhum pedido parado.</p>}
      </CardContent>
    </Card>
  );
}

export function NumerosSection() {
  const fn = useServerFn(situacaoVoz);
  const acesso = useMeuAcesso();
  const q = useQuery({ queryKey: ["situacao-voz"], queryFn: () => fn(), retry: false, refetchInterval: 60_000 });
  const [comprar, setComprar] = useState(false);
  const [recarga, setRecarga] = useState(false);
  const [correcao, setCorrecao] = useState<NumeroVoz | null>(null);
  if (q.isLoading) return <Skeleton className="h-40 w-full" />;
  if (q.isError) return <p role="alert" className="text-sm text-destructive">{translateError(q.error)}</p>;
  const s = q.data;
  if (!s?.ativa) return null;
  const titular = !!acesso.data?.isPrincipal;
  const liberado = s.plano || s.isento;
  return (
    <>
      <Card className="border-border bg-card/20 backdrop-blur-2xl">
        <CardHeader className="flex-row flex-wrap items-start justify-between gap-4 space-y-0">
          <div>
            <CardTitle className="text-base">Números da Omniasyn</CardTitle>
            <CardDescription>Número fixo por {moedaVoz(MENSALIDADE_NUMERO)}/mês, já ligado ao painel, sem contratar operadora.</CardDescription>
          </div>
          {s.vendaDeNumeros && s.plano && titular ? <Button size="sm" onClick={() => setComprar(true)}><Plus />Comprar número</Button> : null}
        </CardHeader>
        <CardContent>
          {s.numeros.length ? (
            <ul className="divide-y divide-border">{s.numeros.map((n) => <LinhaNumero key={n.id} n={n} titular={titular} corrigir={() => setCorrecao(n)} />)}</ul>
          ) : (
            <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border p-8 text-center">
              <Phone className="h-6 w-6 text-primary" />
              <p className="text-sm text-muted-foreground">
                {!liberado ? "Comprar números faz parte do Plano Omniasyn Voz." : s.vendaDeNumeros ? "Você ainda não tem um número. Escolha o DDD e compre em poucos minutos." : "A compra de números abre em breve. Enquanto isso, use uma linha da sua operadora."}
              </p>
              {!liberado ? <Button asChild size="sm"><Link to="/cobranca">Ver o plano</Link></Button> : null}
            </div>
          )}
        </CardContent>
      </Card>
      {s.operadora ? <Operadora o={s.operadora} /> : null}
      <PedidoNumeroDialog aberto={comprar} fechar={() => setComprar(false)} disponivel={s.disponivel} recarregar={() => { setComprar(false); setRecarga(true); }} />
      {correcao ? <PedidoNumeroDialog key={correcao.id} aberto corrigir={{ id: correcao.id, numero: correcao.escolhido ?? "", motivo: correcao.motivo }} fechar={() => setCorrecao(null)} disponivel={s.disponivel} recarregar={() => undefined} /> : null}
      <RecargaDialog aberto={recarga} fechar={() => setRecarga(false)} />
    </>
  );
}
