import { useRef } from "react";

import { Label } from "@/components/ui/label";
import { camposDesconhecidos, partesPrompt } from "@/lib/campanha-csv";
import { cn } from "@/lib/utils";

// Cores dos campos, na ordem das colunas do arquivo (tokens do tema).
const CORES = [
  "bg-primary/15 text-primary",
  "bg-success/15 text-success",
  "bg-warning/20 text-warning-foreground",
  "bg-chart-4/20 text-chart-4",
  "bg-chart-5/20 text-chart-5",
];
const corDoCampo = (campos: string[], campo: string | null) => CORES[Math.max(0, campos.indexOf(campo ?? "")) % CORES.length];

/** Prompt da ligação com os campos do CSV coloridos e inseríveis por clique. */
export function PromptCampos({
  id,
  campos,
  valor,
  onChange,
  maxLength,
}: {
  id: string;
  campos: string[];
  valor: string;
  onChange: (valor: string) => void;
  maxLength: number;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  const fundo = useRef<HTMLDivElement>(null);
  const faltando = camposDesconhecidos(valor, campos);

  const inserir = (campo: string) => {
    const el = area.current;
    const inicio = el?.selectionStart ?? valor.length;
    const fim = el?.selectionEnd ?? valor.length;
    const marcador = `[${campo}]`;
    onChange((valor.slice(0, inicio) + marcador + valor.slice(fim)).slice(0, maxLength));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(inicio + marcador.length, inicio + marcador.length);
    });
  };

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>Prompt da ligação</Label>
      <div className="flex flex-wrap gap-1.5" aria-label="Campos da lista">
        {campos.map((campo) => (
          <button
            key={campo}
            type="button"
            onClick={() => inserir(campo)}
            title={`Inserir [${campo}] no prompt`}
            className={cn("rounded-md px-2 py-0.5 font-mono text-xs font-medium", corDoCampo(campos, campo))}
          >
            [{campo}]
          </button>
        ))}
      </div>
      <div className="relative rounded-md border border-input focus-within:ring-2 focus-within:ring-ring">
        <div
          ref={fundo}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words px-3 py-2 text-sm leading-6 text-foreground"
        >
          {partesPrompt(valor, campos).map((parte, i) =>
            parte.campo ? (
              <span key={i} className={cn("rounded-sm", parte.existe ? corDoCampo(campos, parte.campo) : "bg-destructive/15 text-destructive")}>
                {parte.texto}
              </span>
            ) : (
              <span key={i}>{parte.texto}</span>
            ),
          )}
          {"\n"}
        </div>
        <textarea
          id={id}
          ref={area}
          rows={5}
          maxLength={maxLength}
          value={valor}
          onChange={(e) => onChange(e.target.value)}
          onScroll={(e) => {
            if (fundo.current) fundo.current.scrollTop = e.currentTarget.scrollTop;
          }}
          aria-describedby={`${id}-ajuda`}
          placeholder="Ex.: Você está ligando para [nome] para falar sobre [plano]."
          className="relative block w-full resize-y bg-transparent px-3 py-2 text-sm leading-6 text-transparent caret-foreground outline-hidden placeholder:text-muted-foreground"
        />
      </div>
      <p id={`${id}-ajuda`} className={cn("text-xs", faltando.length ? "text-destructive" : "text-muted-foreground")} role={faltando.length ? "alert" : undefined}>
        {faltando.length
          ? `Estes campos não existem na lista: ${faltando.map((c) => `[${c}]`).join(", ")}.`
          : "Clique em um campo para inserir. Em cada ligação, ele é trocado pelo valor daquele contato."}
      </p>
    </div>
  );
}
