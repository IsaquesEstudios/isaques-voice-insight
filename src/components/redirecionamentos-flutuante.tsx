import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { CircleHelp, Headset, Instagram, Facebook } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import somNotificacao from "@/assets/notificacao.mp3.asset.json";
import { Button } from "@/components/ui/button";
import { Button as BotaoAjuda } from "@/design-system/the-cozy-codex-533835";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { abrirConversaPendente, abrirDirectPendente, EVENTO_ABRIR_CONVERSA, EVENTO_ABRIR_DIRECT } from "@/lib/abrir-conversa";
import { listarRedirecionamentos } from "@/lib/whatsapp-ai.functions";
import { contarPorCanal, resumoPorCanal } from "@/lib/redirecionamentos";
import { listarFilaFacebook } from "@/lib/facebook-direct.functions";
import { abrirFacebookPendente, EVENTO_ABRIR_FACEBOOK } from "@/lib/facebook-abrir";
import { WhatsappIcon } from "@/components/whatsapp/whatsapp-navegacao";

/** Botão flutuante com as conversas que a IA passou para atendimento humano. */
export function RedirecionamentosFlutuante({ whatsapp = true, instagram = true, facebook = false }: { whatsapp?: boolean; instagram?: boolean; facebook?: boolean }) {
  const listar = useServerFn(listarRedirecionamentos);
  const navigate = useNavigate();
  const lista = useQuery({
    queryKey: ["whatsapp-redirecionamentos"],
    queryFn: () => listar(),
    refetchInterval: 10_000,
    refetchOnWindowFocus: true,
  });
  const listarFacebook = useServerFn(listarFilaFacebook);
  const filaFacebook = useQuery({ queryKey: ["facebook-fila"], queryFn: () => listarFacebook(), enabled: facebook, refetchInterval: 10000 });
  const itens = [...(lista.data ?? []).filter((r) => (r.canal === "instagram" ? instagram : whatsapp)), ...(facebook ? filaFacebook.data ?? [] : [])];
  const [posicao, setPosicao] = useState<{ x: number; y: number } | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const [ajudaAberta, setAjudaAberta] = useState(false);
  const botao = useRef<HTMLButtonElement>(null);
  const arraste = useRef<{ id: number; x: number; y: number; left: number; top: number; moveu: boolean } | null>(null);
  const limitar = (x: number, y: number) => ({
    x: Math.max(8, Math.min(x, window.innerWidth - 64)),
    y: Math.max(8, Math.min(y, window.innerHeight - 64)),
  });
  useEffect(() => {
    const ajustar = () => setPosicao((atual) => atual ? limitar(atual.x, atual.y) : null);
    window.addEventListener("resize", ajustar);
    return () => window.removeEventListener("resize", ajustar);
  }, []);
  useEffect(() => {
    if (!arrastando) return;
    const anterior = document.documentElement.style.cursor;
    document.documentElement.style.cursor = "move";
    return () => { document.documentElement.style.cursor = anterior; };
  }, [arrastando]);
  const vistos = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!lista.data) return;
    const chaves = new Set(lista.data.filter((r) => (r.canal === "instagram" ? instagram : whatsapp)).map((r) => `${r.conversationId}|${r.em}`));
    const anteriores = vistos.current;
    if (anteriores && [...chaves].some((k) => !anteriores.has(k))) {
      new Audio(somNotificacao.url).play().catch(() => {});
    }
    vistos.current = chaves;
  }, [lista.data, instagram, whatsapp]);

  if (!itens.length) return null;
  const porCanal = contarPorCanal(itens);
  const resumo = resumoPorCanal(porCanal);
  return (
    <Popover onOpenChange={(aberto) => { if (!aberto) setAjudaAberta(false); }}>
      <PopoverTrigger asChild>
        <Button
          ref={botao}
          type="button"
          size="icon"
          aria-label={`Conversas aguardando atendente: ${resumo}`}
          title={`Aguardando atendente: ${resumo}`}
          className={`fixed z-50 grid h-14 w-14 touch-none select-none place-items-center rounded-full bg-success text-success-foreground shadow-lg hover:bg-success/90 [&_svg]:size-6 ${posicao ? "" : "bottom-6 right-6"} ${arrastando ? "cursor-move" : "cursor-pointer"}`}
          style={posicao ? { left: posicao.x, top: posicao.y } : undefined}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            const r = e.currentTarget.getBoundingClientRect();
            arraste.current = { id: e.pointerId, x: e.clientX, y: e.clientY, left: r.left, top: r.top, moveu: false };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const atual = arraste.current;
            if (!atual || atual.id !== e.pointerId || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const dx = e.clientX - atual.x;
            const dy = e.clientY - atual.y;
            if (!atual.moveu && Math.hypot(dx, dy) < 5) return;
            atual.moveu = true;
            setArrastando(true);
            setPosicao(limitar(atual.left + dx, atual.top + dy));
          }}
          onPointerUp={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
            setArrastando(false);
          }}
          onPointerCancel={() => { arraste.current = null; setArrastando(false); }}
          onLostPointerCapture={() => setArrastando(false)}
          onClickCapture={(e) => {
            if (arraste.current?.moveu) {
              e.preventDefault();
              e.stopPropagation();
            }
            arraste.current = null;
          }}
        >
          <Headset className="h-6 w-6" />
          {porCanal.whatsapp > 0 ? (
            <span data-canal="whatsapp" className="absolute -right-2 -top-2 flex items-center gap-1 rounded-full bg-destructive px-1.5 text-xs font-bold leading-6 text-destructive-foreground [&_svg]:size-3!">
              <WhatsappIcon />
              {porCanal.whatsapp}
            </span>
          ) : null}
          {porCanal.instagram > 0 ? (
            <span data-canal="instagram" className="absolute -left-2 -top-2 flex items-center gap-1 rounded-full bg-destructive px-1.5 text-xs font-bold leading-6 text-destructive-foreground [&_svg]:size-3!">
              <Instagram aria-hidden="true" />
              {porCanal.instagram}
            </span>
          ) : null}
          {(porCanal.facebook ?? 0) > 0 ? <span data-canal="facebook" className="absolute bottom-0 flex items-center gap-(--space-1) rounded-full bg-destructive px-(--space-2) text-xs text-destructive-foreground"><Facebook className="size-(--space-3)" aria-hidden="true" />{porCanal.facebook}</span> : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent side="top" align="end" className="w-80 p-0">
        <div className="border-b border-border px-4 py-3">
          <div className="flex items-center justify-between gap-(--space-2)">
            <p className="text-sm font-semibold">Aguardando atendente</p>
            <BotaoAjuda
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Entender a fila de atendimento"
              title="Entender a fila de atendimento"
              aria-expanded={ajudaAberta}
              aria-controls="ajuda-fila-atendimento"
              onClick={() => setAjudaAberta((aberta) => !aberta)}
            >
              <CircleHelp className="size-(--space-4)" aria-hidden="true" />
            </BotaoAjuda>
          </div>
          <p className="text-xs text-muted-foreground">Conversas que a IA redirecionou para você.</p>
          {ajudaAberta ? (
            <div id="ajuda-fila-atendimento" className="mt-(--space-3) space-y-(--space-2) text-xs text-muted-foreground">
              <p>Esta fila reúne conversas do WhatsApp, do Instagram e do Facebook em que a IA transferiu o atendimento para uma pessoa, por solicitação do cliente ou por uma regra do assistente.</p>
              <p>As bolinhas no botão mostram, separadamente, quantas conversas do WhatsApp, do Instagram e do Facebook estão aguardando atendimento humano, não quantas notificações existem no sino.</p>
              <p>Clique em um contato abaixo para abrir a conversa e assumir o atendimento. Ao enviar uma resposta humana, essa conversa sai da fila após a atualização da lista.</p>
            </div>
          ) : null}
        </div>
        <ul className="max-h-80 overflow-y-auto">
          {itens.map((r) => (
            <li key={r.conversationId}>
              <button
                type="button"
                className="w-full px-4 py-2.5 text-left hover:bg-muted"
                onClick={() => {
                  if (r.canal === "facebook") {
                    abrirFacebookPendente.psid = r.psid;
                    abrirFacebookPendente.fbId = r.fbId;
                    window.dispatchEvent(new Event(EVENTO_ABRIR_FACEBOOK));
                    navigate({ to: "/facebook-messenger" });
                    return;
                  }
                  if (r.canal === "instagram") {
                    abrirDirectPendente.igsid = r.igsid ?? null;
                    window.dispatchEvent(new Event(EVENTO_ABRIR_DIRECT));
                    navigate({ to: "/instagram-direct" });
                    return;
                  }
                  abrirConversaPendente.id = r.conversationId;
                  window.dispatchEvent(new Event(EVENTO_ABRIR_CONVERSA));
                  navigate({ to: "/whatsapp" });
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2 text-sm font-medium [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground">
                    {r.canal === "facebook" ? <Facebook aria-label="Facebook" /> : r.canal === "instagram" ? <Instagram aria-label="Instagram" /> : <span role="img" aria-label="WhatsApp"><WhatsappIcon /></span>}
                    <span className="truncate">{r.nome}</span>
                  </span>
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
