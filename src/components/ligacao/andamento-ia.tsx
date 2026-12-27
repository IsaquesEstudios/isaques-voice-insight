import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2, PhoneOff } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { translateError } from "@/lib/error-messages";
import { desligarLigacaoIa, situacaoLigacaoIa } from "@/lib/ligacao.functions";
import { RESULTADOS_IA } from "@/lib/ligacao-ia";
import { moedaVoz } from "@/lib/voz-tarifas";

/** O resumo sai alguns segundos depois de desligar; passado esse tempo, ele não vem mais. */
const ESPERA_RESUMO = 60_000;

export function AndamentoIa({ id, para, onNova }: { id: string; para: string; onNova: () => void }) {
  const [fechouEm, setFechouEm] = useState<number | null>(null);
  const q = useQuery({
    queryKey: ["ligacao-ia", id],
    queryFn: () => situacaoLigacaoIa({ data: { id } }),
    refetchInterval: (s) => {
      const d = s.state.data;
      return d && (d.status === "nao_atendida" || d.resultado || (fechouEm && Date.now() - fechouEm > ESPERA_RESUMO)) ? false : 3_000;
    },
  });
  const d = q.data;
  useEffect(() => { if (d?.status === "encerrada") setFechouEm((t) => t ?? Date.now()); }, [d?.status]);

  const desligar = useMutation({
    mutationFn: () => desligarLigacaoIa({ data: { id } }),
    onSuccess: () => void q.refetch(),
    onError: (e) => toast.error(translateError(e)),
  });

  const aberta = !d || d.status === "aberta";
  const semResumo = fechouEm !== null && Date.now() - fechouEm > ESPERA_RESUMO;
  const titulo = q.isError && !d ? "Não foi possível acompanhar a ligação"
    : aberta ? (d?.atendida_em ? "Em conversa" : "Chamando")
      : d.status === "nao_atendida" ? "Ninguém atendeu"
        : d.resultado ? RESULTADOS_IA[d.resultado] : semResumo ? "Ligação encerrada" : "Preparando o resumo";
  const texto = q.isError && !d ? "A ligação continua. Veja o resultado em Histórico."
    : aberta ? "Pode sair desta tela: o resultado também fica em Histórico."
      : d.status === "nao_atendida" ? "Nada foi cobrado."
        : d.resumo ?? (semResumo ? "Esta ligação terminou sem resumo." : "");

  return (
    <div className="space-y-4">
      <div role="status" className="space-y-1">
        <p className="text-sm text-muted-foreground">Ligação para {para}</p>
        <p className="flex items-center gap-2 text-lg font-semibold">
          {titulo}
          {aberta || titulo === "Preparando o resumo" ? <Loader2 className="h-4 w-4 animate-spin text-primary motion-reduce:animate-none" aria-hidden /> : null}
        </p>
        {texto ? <p className="max-w-prose text-sm">{texto}</p> : null}
        {d?.status === "encerrada" ? <p className="text-sm text-muted-foreground">{Math.floor(d.segundos / 60)}min{String(d.segundos % 60).padStart(2, "0")}, {moedaVoz(d.custo)}</p> : null}
      </div>
      {aberta && !q.isError
        ? <Button variant="destructive" disabled={desligar.isPending} onClick={() => desligar.mutate()}><PhoneOff className="mr-2 h-4 w-4" />Desligar</Button>
        : <Button variant="outline" onClick={onNova}>Fazer outra ligação</Button>}
    </div>
  );
}
