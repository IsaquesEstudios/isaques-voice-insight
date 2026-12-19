import { useEffect, useRef, useState } from "react";
import {
  LiveKitRoom,
  RoomAudioRenderer,
  useLocalParticipant,
  useRemoteParticipants,
} from "@livekit/components-react";
import { Mic, MicOff, PhoneOff } from "lucide-react";

import { Button } from "@/components/ui/button";

function duracao(segundos: number) {
  return `${String(Math.floor(segundos / 60)).padStart(2, "0")}:${String(segundos % 60).padStart(2, "0")}`;
}

function Painel({ numero, onFim }: { numero: string; onFim: (motivo: string) => void }) {
  const remotos = useRemoteParticipants();
  const { localParticipant } = useLocalParticipant();
  const [mudo, setMudo] = useState(false);
  const [segundos, setSegundos] = useState(0);
  const jaEntrou = useRef(false);

  const telefone = remotos.find((p) => p.identity.startsWith("telefone-"));
  const atendida = telefone?.attributes?.["sip.callStatus"] === "active";

  useEffect(() => {
    void localParticipant.setMicrophoneEnabled(!mudo).catch(() => undefined);
  }, [mudo, localParticipant]);

  useEffect(() => {
    if (telefone) {
      jaEntrou.current = true;
      return;
    }
    if (jaEntrou.current) {
      onFim(atendida ? "Ligação encerrada." : "A ligação terminou sem ser atendida.");
      return;
    }
    const limite = setTimeout(() => onFim("A operadora não completou a ligação."), 45_000);
    return () => clearTimeout(limite);
  }, [telefone, atendida, onFim]);

  useEffect(() => {
    if (!atendida) return;
    const relogio = setInterval(() => setSegundos((s) => s + 1), 1000);
    return () => clearInterval(relogio);
  }, [atendida]);

  return (
    <div className="flex flex-col items-center gap-4 rounded-lg border border-border p-6 text-center">
      <div role="status" aria-live="polite">
        <p className="text-sm text-muted-foreground">{atendida ? "Em ligação" : "Chamando…"}</p>
        <p className="font-mono text-xl font-semibold text-foreground">{numero}</p>
        <p className="font-mono text-sm text-muted-foreground">{duracao(segundos)}</p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <Button type="button" variant="outline" onClick={() => setMudo((m) => !m)}>
          {mudo ? <MicOff className="mr-2 h-4 w-4" /> : <Mic className="mr-2 h-4 w-4" />}
          {mudo ? "Ativar microfone" : "Silenciar microfone"}
        </Button>
        <Button type="button" variant="destructive" onClick={() => onFim("Ligação encerrada.")}>
          <PhoneOff className="mr-2 h-4 w-4" />
          Desligar
        </Button>
      </div>
    </div>
  );
}

/** Ligação em andamento pelo computador: a pessoa fala pelo microfone do navegador. */
export function ChamadaPc({
  token,
  serverUrl,
  numero,
  onFim,
}: {
  token: string;
  serverUrl: string;
  numero: string;
  onFim: (motivo: string) => void;
}) {
  return (
    <LiveKitRoom
      token={token}
      serverUrl={serverUrl}
      connect
      audio
      video={false}
      onError={(e) =>
        onFim(
          /permission|notallowed/i.test(`${e.name} ${e.message}`)
            ? "O navegador bloqueou o microfone. Libere o microfone no cadeado da barra de endereço e ligue de novo."
            : "Não foi possível conectar o áudio da ligação.",
        )
      }
    >
      <RoomAudioRenderer />
      <Painel numero={numero} onFim={onFim} />
    </LiveKitRoom>
  );
}
