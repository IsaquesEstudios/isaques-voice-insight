import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Phone } from "lucide-react";
import { useEffect, useRef } from "react";

import somNotificacao from "@/assets/notificacao.mp3.asset.json";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { abrirConversaPendente, EVENTO_ABRIR_CONVERSA } from "@/lib/abrir-conversa";
import { listarRedirecionamentos } from "@/lib/whatsapp-ai.functions";

/** Botão flutuante com as conversas que a IA passou para atendimento humano. */
export function RedirecionamentosFlutuante() {
  const listar = useServerFn(listarRedirecionamentos);
  const navigate = useNavigate();
  const lista = useQuery({
    queryKey: ["whatsapp-redirecionamentos"],
    queryFn: () => listar(),
    refetchInterval: 10_000,
    refetchOnWindowFocus: true,
  });
  const itens = lista.data ?? [];
  const vistos = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!lista.data) return;
    const chaves = new Set(lista.data.map((r) => `${r.conversationId}|${r.em}`));
    if (vistos.current && [...chaves].some((k) => !vistos.current!.has(k))) {
      new Audio(somNotificacao.url).play().catch(() => {});
    }
    vistos.current = chaves;
  }, [lista.data]);

  if (!itens.length) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Conversas redirecionadas para atendimento humano"
          className="fixed bottom-6 right-6 z-50 grid h-14 w-14 place-items-center rounded-full bg-success text-success-foreground shadow-lg transition-transform hover:scale-105"
        >
          <Phone className="h-6 w-6" />
          <span className="absolute -right-1 -top-1 grid min-w-6 place-items-center rounded-full bg-destructive px-1.5 text-xs font-bold leading-6 text-destructive-foreground">
            {itens.length}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="end" className="w-80 p-0">
        <div className="border-b border-border px-4 py-3">
          <p className="text-sm font-semibold">Aguardando atendente</p>
          <p className="text-xs text-muted-foreground">Conversas que a IA redirecionou para você.</p>
        </div>
        <ul className="max-h-80 overflow-y-auto">
          {itens.map((r) => (
            <li key={r.conversationId}>
              <button
                type="button"
                className="w-full px-4 py-2.5 text-left hover:bg-muted"
                onClick={() => {
                  abrirConversaPendente.id = r.conversationId;
                  window.dispatchEvent(new Event(EVENTO_ABRIR_CONVERSA));
                  navigate({ to: "/whatsapp" });
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-medium">{r.nome}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {new Date(r.em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                  </span>
                </div>
                {r.motivo ? <p className="line-clamp-2 text-xs text-muted-foreground">{r.motivo}</p> : null}
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
