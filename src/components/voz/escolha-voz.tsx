import { Loader2, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { translateError } from "@/lib/error-messages";
import { JEITOS, VELOCIDADES, VOZ_DO_AGENTE, type VozDoAgente } from "@/lib/ligacao-ia";
import { vozDaLista, vozDoAtendente, VOZES, type Voz } from "@/lib/vozes-atendente";
import { ouvirVoz } from "@/lib/whatsapp-ai.functions";

const FILTROS = [["todas", "Todas"], ["feminina", "Femininas"], ["masculina", "Masculinas"]] as const;
const GENERO: Record<Voz["genero"], string> = { feminina: "Feminina", masculina: "Masculina" };
/** Amostras já gravadas nesta visita: ouvir de novo não gasta outra gravação. */
const gravadas = new Map<string, string>();

function useAmostra(nome: string) {
  const [estado, setEstado] = useState<{ chave: string; carregando: boolean } | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  /** Muda a cada clique: a gravação que chega atrasada não toca por cima da nova. */
  const pedido = useRef(0);
  const parar = () => { pedido.current += 1; audio.current?.pause(); audio.current = null; setEstado(null); };
  useEffect(() => () => { pedido.current += 1; audio.current?.pause(); }, []);

  const chaveDe = (v: VozDoAgente) => [v.voz_id, v.velocidade, v.jeito, nome].join("|");
  const ouvir = async (v: VozDoAgente) => {
    const chave = chaveDe(v), era = estado?.chave === chave;
    parar();
    if (era) return;
    const meu = pedido.current;
    try {
      let som = gravadas.get(chave);
      if (!som) {
        setEstado({ chave, carregando: true });
        som = (await ouvirVoz({ data: { ...v, nome } })).audio;
        gravadas.set(chave, som);
      }
      if (meu !== pedido.current) return;
      const a = new Audio(som);
      audio.current = a;
      a.onended = () => { if (audio.current === a) parar(); };
      setEstado({ chave, carregando: false });
      await a.play();
    } catch (e) {
      if (meu !== pedido.current) return;
      parar();
      toast.error(translateError(e));
    }
  };
  return { ouvir, parar, situacao: (v: VozDoAgente) => (estado?.chave !== chaveDe(v) ? "parada" : estado.carregando ? "gravando" : "tocando") };
}

function Icone({ s }: { s: string }) {
  return s === "gravando" ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : s === "tocando" ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />;
}

function Opcoes<T extends string>({ titulo, opcoes, valor, onChange }: { titulo: string; opcoes: Record<T, string>; valor: T; onChange: (v: T) => void }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{titulo}</legend>
      <div className="flex flex-wrap gap-2">
        {(Object.entries(opcoes) as [T, string][]).map(([id, nome]) => (
          <Button key={id} type="button" size="sm" variant={valor === id ? "default" : "outline"} aria-pressed={valor === id} onClick={() => onChange(id)}>{nome}</Button>
        ))}
      </div>
    </fieldset>
  );
}

/** Lista de vozes com amostra gravada na hora. Com `onAjuste`, a velocidade e o jeito também mudam. */
export function EscolhaVoz({ valor, salva, nome = "", onChange, onAjuste, nota }: {
  valor: VozDoAgente; salva?: string | null; nome?: string; onChange: (id: string) => void; onAjuste?: (m: Partial<VozDoAgente>) => void; nota?: string;
}) {
  const [filtro, setFiltro] = useState<(typeof FILTROS)[number][0]>("todas");
  const { ouvir, parar, situacao } = useAmostra(nome);
  const escolhida = vozDoAtendente(valor.voz_id);
  const atual = { ...valor, voz_id: escolhida.id };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border px-4 py-3">
        <p className="text-sm" aria-live="polite">
          <strong className="block text-base">{escolhida.nome}</strong>
          {GENERO[escolhida.genero]}, {escolhida.descricao.toLowerCase()}
        </p>
        <Button type="button" onClick={() => void ouvir(atual)}>
          <Icone s={situacao(atual)} />{situacao(atual) === "gravando" ? "Gravando" : situacao(atual) === "tocando" ? "Parar" : onAjuste ? "Ouvir com estes ajustes" : "Ouvir"}
        </Button>
      </div>
      {salva && !vozDaLista(salva) ? <p className="text-sm text-muted-foreground">A voz salva antes não existe mais. A linha passa a usar {vozDoAtendente(null).nome}; escolha outra ou salve para manter.</p> : null}
      {onAjuste ? (
        <div className="grid gap-5 sm:grid-cols-2">
          <Opcoes titulo="Velocidade" opcoes={VELOCIDADES} valor={valor.velocidade} onChange={(velocidade) => { parar(); onAjuste({ velocidade }); }} />
          <Opcoes titulo="Jeito de falar" opcoes={JEITOS} valor={valor.jeito} onChange={(jeito) => { parar(); onAjuste({ jeito }); }} />
        </div>
      ) : null}
      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">Voz</legend>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar vozes">
          {FILTROS.map(([id, titulo]) => (
            <Button key={id} type="button" size="sm" variant={filtro === id ? "default" : "outline"} aria-pressed={filtro === id} onClick={() => setFiltro(id)}>{titulo}</Button>
          ))}
        </div>
        <ul className="max-h-80 divide-y divide-border overflow-y-auto rounded-xl border border-border">
          {VOZES.filter((v) => filtro === "todas" || v.genero === filtro).map((v) => {
            const ativa = v.id === escolhida.id, s = situacao({ ...valor, voz_id: v.id });
            return (
              <li key={v.id} className={`flex items-center gap-3 px-3 py-2 transition-colors ${ativa ? "bg-primary/10" : "hover:bg-foreground/[0.04]"}`}>
                <Button type="button" size="icon" variant="outline" className="shrink-0 rounded-full" aria-label={`${s === "parada" ? "Ouvir" : "Parar"} ${v.nome}`} onClick={() => void ouvir({ ...valor, voz_id: v.id })}><Icone s={s} /></Button>
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-1">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{v.nome}</span>
                    <span className="block text-sm text-muted-foreground">{GENERO[v.genero]}, {v.descricao.toLowerCase()}</span>
                  </span>
                  <input type="radio" name="voz-atendente" value={v.id} checked={ativa} onChange={() => { parar(); onChange(v.id); }} className="h-4 w-4 shrink-0 accent-primary" />
                </label>
              </li>
            );
          })}
        </ul>
      </fieldset>
      <p className="text-sm text-muted-foreground">Cada amostra leva alguns segundos e usa a sua chave do Gemini.{nota ? ` ${nota}` : ""}</p>
    </div>
  );
}

/** Voz da linha recebida: só a voz muda. */
export const vozSemAjuste = (voz_id: string): VozDoAgente => ({ ...VOZ_DO_AGENTE, voz_id });
