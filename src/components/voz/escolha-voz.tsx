import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { moedaVoz } from "@/lib/voz-tarifas";
import { precoDaVoz, vozDaLista, vozDoAtendente, VOZES, type Voz } from "@/lib/vozes-atendente";

const FILTROS = [["todas", "Todas"], ["feminina", "Femininas"], ["masculina", "Masculinas"]] as const;
const GENERO: Record<Voz["genero"], string> = { feminina: "Feminina", masculina: "Masculina" };

/** Lista das vozes da Recepcionista IA, com amostra e preço do minuto. */
export function EscolhaVoz({ valor, salva, onChange, preco = precoDaVoz, unidade = "por minuto", nota = "Cobrado por minuto iniciado da ligação recebida, no lugar da tarifa comum. A troca de voz vale para as próximas ligações." }: {
  valor: string; salva: string | null; onChange: (id: string) => void; preco?: (id: string) => number; unidade?: string; nota?: string;
}) {
  const [filtro, setFiltro] = useState<(typeof FILTROS)[number][0]>("todas");
  const [tocando, setTocando] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const escolhida = vozDoAtendente(valor);

  const parar = () => { audio.current?.pause(); audio.current = null; setTocando(null); };
  useEffect(() => () => audio.current?.pause(), []);

  const ouvir = (v: Voz) => {
    const era = tocando === v.id;
    parar();
    if (era) return;
    const a = new Audio(v.amostra);
    audio.current = a;
    setTocando(v.id);
    a.onended = () => { if (audio.current === a) parar(); };
    a.play().catch(() => {
      if (audio.current !== a) return;
      parar();
      toast.error("Não foi possível tocar esta amostra. Tente novamente.");
    });
  };

  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium leading-none">Voz do atendente</legend>
      <p className="text-sm" aria-live="polite">
        Escolhida: <strong>{escolhida.nome}</strong>, {moedaVoz(preco(escolhida.id))} {unidade}
      </p>
      {salva && !vozDaLista(salva) && (
        <p className="text-sm text-muted-foreground">A voz salva antes não existe mais. A linha está sendo atendida pela {vozDoAtendente(null).nome}; escolha outra ou salve para manter.</p>
      )}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar vozes">
        {FILTROS.map(([id, nome]) => (
          <Button key={id} type="button" size="sm" variant={filtro === id ? "default" : "outline"} aria-pressed={filtro === id} onClick={() => { parar(); setFiltro(id); }}>{nome}</Button>
        ))}
      </div>
      <ul className="max-h-96 divide-y divide-border overflow-y-auto rounded-xl border border-border">
        {VOZES.filter((v) => filtro === "todas" || v.genero === filtro).map((v) => {
          const ativa = v.id === escolhida.id;
          return (
            <li key={v.id} className={`flex items-center gap-3 px-3 py-2 transition-colors ${ativa ? "bg-primary/10" : "hover:bg-foreground/[0.04]"}`}>
              <Button type="button" size="icon" variant="outline" className="shrink-0 rounded-full" aria-label={`${tocando === v.id ? "Parar" : "Ouvir"} ${v.nome}, ${v.marca}`} onClick={() => ouvir(v)}>
                {tocando === v.id ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </Button>
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-1">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{v.nome}</span>
                  <span className="block text-xs text-muted-foreground">{GENERO[v.genero]}. {v.descricao}. {v.marca}</span>
                </span>
                <span className="shrink-0 text-right text-sm font-semibold tabular-nums">{moedaVoz(preco(v.id))}<span className="block text-xs font-normal text-muted-foreground">{unidade}</span></span>
                <input type="radio" name="voz-atendente" value={v.id} checked={ativa} onChange={() => onChange(v.id)} className="h-4 w-4 shrink-0 accent-primary" />
              </label>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground">{nota}</p>
    </fieldset>
  );
}
