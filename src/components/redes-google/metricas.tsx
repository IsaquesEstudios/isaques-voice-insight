import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button, Card } from "@/design-system/the-cozy-codex-533835";
import type { PeriodoDias } from "@/lib/redes-google-regras";
import { apoio, titulo } from "./pagina";

export const numero = (n: number) => n.toLocaleString("pt-BR");
const dia = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export function SeletorPeriodo({ dias, mudar, atualizando }: { dias: PeriodoDias; mudar: (d: PeriodoDias) => void; atualizando: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-[var(--space-3)]">
      <div role="group" aria-label="Período" className="flex flex-wrap gap-[var(--space-2)]">
        {([7, 28, 90] as const).map((d) => <Button key={d} type="button" size="sm" variant={dias === d ? "primary" : "outline"} aria-pressed={dias === d} onClick={() => mudar(d)}>{d} dias</Button>)}
      </div>
      <span className={apoio} role="status">{atualizando ? "Atualizando…" : "Até ontem. Os dois últimos dias ainda podem mudar."}</span>
    </div>
  );
}

/** Números do período numa lista só, sem um cartão para cada um. */
export function Numeros({ itens }: { itens: { nome: string; valor: string }[] }) {
  return (
    <Card>
      <dl className="grid grid-cols-2 gap-[var(--space-5)] lg:grid-cols-5">
        {itens.map((i) => <div key={i.nome} className="min-w-0"><dt className={apoio}>{i.nome}</dt><dd className="text-[length:var(--text-xl)] font-[number:var(--weight-semibold)] tabular-nums text-foreground">{i.valor}</dd></div>)}
      </dl>
    </Card>
  );
}

export function GraficoDias({ nome, dados }: { nome: string; dados: { dia: string; valor: number }[] }) {
  const total = dados.reduce((t, d) => t + d.valor, 0);
  return (
    <Card>
      <h2 className={titulo}>{nome} por dia</h2>
      {total ? (
        <div className="mt-[var(--space-4)] h-64" role="img" aria-label={`${nome} por dia: ${numero(total)} no período`}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={dados} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="dia" tickFormatter={dia} minTickGap={28} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} />
              <YAxis allowDecimals={false} width={48} tickFormatter={numero} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} />
              <Tooltip labelFormatter={(v) => dia(String(v))} formatter={(v) => [numero(Number(v)), nome]} contentStyle={{ background: "var(--popover)", color: "var(--popover-foreground)", border: "1px solid var(--border)", borderRadius: 8 }} />
              <Line type="linear" dataKey="valor" stroke="var(--chart-1)" strokeWidth={2} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : <p className={`mt-[var(--space-3)] ${apoio}`}>Sem registros neste período. Experimente um período maior.</p>}
    </Card>
  );
}
