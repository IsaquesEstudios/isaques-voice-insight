import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/design-system/the-cozy-codex-533835";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { consultarPreviaExtra, contratarContaExtra } from "@/lib/contas-extras.functions";
import { getStripeEnvironment } from "@/lib/stripe";
import { moedaExtra, type CanalExtra } from "@/lib/contas-extras";
import type { PreviaContaExtra } from "@/lib/contas-extras.server";
import "./contas-extras.css";

export function ConfirmacaoContaExtra({ canal, previa, erro, ocupado, confirmar, fechar }: {
  canal: CanalExtra; previa: PreviaContaExtra | null; erro: string | null; ocupado: boolean; confirmar: () => void; fechar: () => void;
}) {
  return <>
    <DialogHeader>
      <DialogTitle>Adicionar +1 conta de {canal === "instagram" ? "Instagram" : "WhatsApp"}</DialogTitle>
      <DialogDescription>Este adicional aumenta sua cobrança mensal recorrente em R$ 50,00.</DialogDescription>
    </DialogHeader>
    <div className="contas-extras-confirmacao" aria-live="polite">
      {!previa && !erro ? <p role="status">Consultando sua assinatura e o valor a cobrar...</p> : null}
      {previa ? <>
        <dl className="contas-extras-valores">
          <div><dt>Valor mensal atual</dt><dd>{moedaExtra(previa.atualCentavos)}/mês</dd></div>
          <div><dt>+1 conta adicional</dt><dd>+R$ 50,00/mês</dd></div>
          <div className="contas-extras-total"><dt>Novo total mensal recorrente</dt><dd>{moedaExtra(previa.novoCentavos)}/mês</dd></div>
          <div><dt>Cobrança hoje</dt><dd>{moedaExtra(previa.hojeCentavos)}</dd></div>
        </dl>
        <p>{previa.testeGratis ? "Nenhuma cobrança durante o teste grátis. O novo valor mensal passa a valer ao final do teste." : "O valor de hoje é a prévia da Stripe para o ajuste proporcional e será cobrado na forma de pagamento da sua assinatura."}</p>
        <p>Os totais mensais são os valores dos itens da assinatura, antes de descontos e impostos. A cobrança de hoje já considera o ajuste calculado pela Stripe.</p>
        <p>A contratação libera uma vaga; você conecta a conta depois. Desconectar uma conta não cancela o adicional. Gerencie alterações em Cobrança.</p>
      </> : null}
      {erro ? <p role="alert">{erro}</p> : null}
      <div className="contas-extras-acoes">
        <Button variant="outline" onClick={fechar} disabled={ocupado}>Cancelar</Button>
        {previa ? <Button onClick={confirmar} disabled={ocupado || Boolean(erro)}>{ocupado ? "Confirmando..." : `Confirmar aumento para ${moedaExtra(previa.novoCentavos)}/mês`}</Button> : null}
      </div>
    </div>
  </>;
}

export function ContaExtraButton({ canal, onContratada, children }: { canal: CanalExtra; onContratada?: () => void; children?: React.ReactNode }) {
  const consultar = useServerFn(consultarPreviaExtra);
  const contratar = useServerFn(contratarContaExtra);
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [previa, setPrevia] = useState<PreviaContaExtra | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  async function abrir() {
    setAberto(true); setPrevia(null); setErro(null); setOcupado(true);
    try { setPrevia(await consultar({ data: { canal, environment: getStripeEnvironment() } })); }
    catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível consultar a cobrança."); }
    finally { setOcupado(false); }
  }
  async function confirmar() {
    if (!previa || ocupado) return;
    setOcupado(true);
    try {
      await contratar({ data: { token: previa.token } });
      await qc.invalidateQueries();
      toast.success(`Conta extra contratada. Novo valor mensal: ${moedaExtra(previa.novoCentavos)}.`);
      setAberto(false); onContratada?.();
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível confirmar a contratação."); }
    finally { setOcupado(false); }
  }
  return <>
    <Button variant="outline" onClick={abrir} disabled={ocupado}><Plus />{children ?? "Adicionar conta (+R$ 50/mês)"}</Button>
    <Dialog open={aberto} onOpenChange={(v) => { if (!ocupado) setAberto(v); }}>
      <DialogContent onEscapeKeyDown={(e) => { if (ocupado) e.preventDefault(); }} onPointerDownOutside={(e) => { if (ocupado) e.preventDefault(); }}>
        <ConfirmacaoContaExtra canal={canal} previa={previa} erro={erro} ocupado={ocupado} confirmar={confirmar} fechar={() => setAberto(false)} />
      </DialogContent>
    </Dialog>
  </>;
}