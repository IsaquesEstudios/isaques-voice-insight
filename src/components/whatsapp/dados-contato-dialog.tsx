import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { obterDadosCapturados } from "@/lib/whatsapp-ai.functions";

export function DadosContatoDialog({
  conversationId,
  nome,
  telefone,
  children,
}: {
  conversationId: string;
  nome: string;
  telefone: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const obter = useServerFn(obterDadosCapturados);
  const q = useQuery({
    queryKey: ["whatsapp-dados-capturados", conversationId],
    queryFn: () => obter({ data: { conversationId } }),
    enabled: open,
    staleTime: 0,
  });
  const entradas = Object.entries(q.data?.dados ?? {}).filter(([, v]) => String(v).trim());

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{nome}</DialogTitle>
          <DialogDescription>{telefone}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <p className="text-sm font-semibold">Dados capturados pela IA</p>
          {q.isLoading ? (
            <Loader2 className="size-4 animate-spin text-muted-foreground" />
          ) : q.error ? (
            <p className="text-sm text-destructive">{(q.error as Error).message}</p>
          ) : q.data?.aviso ? (
            <p className="text-sm text-muted-foreground">{q.data.aviso}</p>
          ) : entradas.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum dado capturado ainda.</p>
          ) : (
            <dl className="divide-y divide-border rounded-md border border-border">
              {entradas.map(([k, v]) => (
                <div key={k} className="grid grid-cols-[40%_1fr] gap-2 px-3 py-2 text-sm">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="break-words font-medium">{String(v)}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
