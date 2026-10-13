import { Pause, Play, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import { audioGlobal, useAudioGlobal } from "@/lib/audio-global";

function tempo(s: number) {
  if (!Number.isFinite(s) || s < 0) return "0:00";
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}

export function AudioFlutuante() {
  const a = useAudioGlobal();
  const mobile = useIsMobile();
  if (!a.src || mobile || a.visiveis > 0) return null;
  const pct = a.duracao > 0 ? Math.min(a.atual / a.duracao, 1) * 100 : 0;
  return (
    <div className="fixed bottom-6 left-1/2 z-50 flex w-[22rem] -translate-x-1/2 items-center gap-3 rounded-full border border-border bg-card px-3 py-2 shadow-lg">
      <Button
        type="button"
        size="icon"
        className="h-9 w-9 shrink-0 rounded-full"
        onClick={() => a.src && audioGlobal.alternar(a.src)}
        aria-label={a.tocando ? "Pausar áudio" : "Reproduzir áudio"}
      >
        {a.tocando ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
      </Button>
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-medium text-foreground">{a.titulo}</p>
        <div
          className="mt-1 h-1.5 w-full cursor-pointer rounded-full bg-muted"
          onClick={(e) => {
            if (!a.src || a.duracao <= 0) return;
            const r = e.currentTarget.getBoundingClientRect();
            audioGlobal.buscar(a.src, ((e.clientX - r.left) / r.width) * a.duracao);
          }}
        >
          <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
        {tempo(a.atual)} / {tempo(a.duracao)}
      </span>
      <Button type="button" size="icon" variant="ghost" className="h-8 w-8 shrink-0 rounded-full" onClick={() => audioGlobal.fechar()} aria-label="Fechar áudio">
        <X className="h-4 w-4" />
      </Button>
    </div>
  );
}
