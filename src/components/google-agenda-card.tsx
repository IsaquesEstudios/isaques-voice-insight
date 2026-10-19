import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarDays, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { desconectarGoogle, statusGoogle, urlConexaoGoogle } from "@/lib/google-agenda.functions";

export function GoogleAgendaCard() {
  const qc = useQueryClient();
  const getStatus = useServerFn(statusGoogle);
  const getUrl = useServerFn(urlConexaoGoogle);
  const desconectar = useServerFn(desconectarGoogle);
  const status = useQuery({ queryKey: ["google-agenda"], queryFn: () => getStatus() });

  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get("google");
    if (p === "ok") toast.success("Google Agenda vinculado.");
    if (p === "erro") toast.error("Não foi possível vincular o Google Agenda. Tente novamente.");
    if (p) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  const conectar = useMutation({
    mutationFn: () => getUrl(),
    onSuccess: ({ url }) => { window.location.href = url; },
    onError: (e: Error) => toast.error(e.message),
  });
  const remover = useMutation({
    mutationFn: () => desconectar(),
    onSuccess: () => { toast.success("Google Agenda desvinculado."); qc.invalidateQueries({ queryKey: ["google-agenda"] }); qc.invalidateQueries({ queryKey: ["agenda"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const conectado = status.data?.conectado;
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-4">
      <div className="flex items-center gap-3">
        <CalendarDays className="h-5 w-5 text-primary" />
        <div>
          <p className="text-sm font-semibold text-foreground">Google Agenda</p>
          <p className="text-xs text-muted-foreground">
            {status.data?.aviso ?? (conectado ? `Vinculado${status.data?.email ? ` · ${status.data.email}` : ""}` : "Sincronize a Agenda do painel com o seu Google Agenda.")}
          </p>
        </div>
      </div>
      {conectado ? (
        <Button variant="outline" disabled={remover.isPending} onClick={() => remover.mutate()}>Desvincular</Button>
      ) : (
        <Button disabled={conectar.isPending || status.isPending} onClick={() => conectar.mutate()}>
          {conectar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Vincular Google
        </Button>
      )}
    </div>
  );
}
