import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, ChevronRight, Loader2, Plus, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { useIsMobile } from "@/hooks/use-mobile";

import { DashboardShell } from "@/components/dashboard/shell";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  excluirEvento,
  listarEventos,
  marcarAgendaVista,
  salvarEvento,
  type EventoAgenda,
} from "@/lib/agenda.functions";

export const Route = createFileRoute("/_authenticated/agenda")({
  component: AgendaPage,
  head: () => ({
    meta: [
      { title: "Agenda | Omniasyn" },
      { name: "description", content: "Veja e organize as reuniões marcadas no mês." },
      { property: "og:title", content: "Agenda | Omniasyn" },
      { property: "og:description", content: "Calendário mensal com as reuniões da sua operação." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const mesmoDia = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const pad = (n: number) => String(n).padStart(2, "0");
const localInput = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

type Form = { id: string | null; titulo: string; descricao: string; contato: string; inicio: string; fim: string };

function AgendaPage() {
  const hoje = new Date();
  const [mes, setMes] = useState(() => new Date(hoje.getFullYear(), hoje.getMonth(), 1));
  const [form, setForm] = useState<Form | null>(null);
  const [diaSel, setDiaSel] = useState<Date | null>(null);
  const [aba, setAba] = useState<"eventos" | "form">("eventos");
  const inicioHoje = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  const qc = useQueryClient();
  const celular = useIsMobile();

  const inicioGrade = new Date(mes);
  inicioGrade.setDate(1 - mes.getDay());
  const fimGrade = new Date(inicioGrade);
  fimGrade.setDate(inicioGrade.getDate() + 42);

  const listar = useServerFn(listarEventos);
  const eventos = useQuery({
    queryKey: ["agenda", mes.toISOString()],
    queryFn: () => listar({ data: { de: inicioGrade.toISOString(), ate: fimGrade.toISOString() } }),
    refetchInterval: 30_000,
  });

  const marcar = useServerFn(marcarAgendaVista);
  useEffect(() => {
    marcar().then(() => qc.invalidateQueries({ queryKey: ["agenda-avisos"] })).catch(() => {});
  }, []);

  const salvar = useServerFn(salvarEvento);
  const excluir = useServerFn(excluirEvento);
  const atualizar = () => {
    qc.invalidateQueries({ queryKey: ["agenda"] });
    qc.invalidateQueries({ queryKey: ["agenda-avisos"] });
  };
  const mSalvar = useMutation({
    mutationFn: (f: Form) =>
      salvar({
        data: {
          id: f.id,
          titulo: f.titulo,
          descricao: f.descricao,
          contato: f.contato,
          inicio: new Date(f.inicio).toISOString(),
          fim: new Date(f.fim).toISOString(),
        },
      }),
    onSuccess: () => { toast.success("Evento salvo"); setForm(null); setAba("eventos"); atualizar(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const mExcluir = useMutation({
    mutationFn: (id: string) => excluir({ data: { id } }),
    onSuccess: () => { toast.success("Evento excluído"); setForm(null); setAba("eventos"); atualizar(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const porDia = useMemo(() => {
    const m = new Map<string, EventoAgenda[]>();
    for (const e of eventos.data?.eventos ?? []) {
      const d = new Date(e.inicio);
      const k = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      m.set(k, [...(m.get(k) ?? []), e]);
    }
    return m;
  }, [eventos.data]);

  const dias = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(inicioGrade);
    d.setDate(inicioGrade.getDate() + i);
    return d;
  });

  const novo = (dia: Date) => {
    const ini = new Date(dia);
    ini.setHours(9, 0, 0, 0);
    const fim = new Date(ini);
    fim.setHours(10);
    setForm({ id: null, titulo: "", descricao: "", contato: "", inicio: localInput(ini), fim: localInput(fim) });
    setDiaSel(new Date(dia));
    setAba("form");
  };
  const abrirDia = (dia: Date) => { setDiaSel(new Date(dia)); setForm(null); setAba("eventos"); };
  const clicarEvento = (e: EventoAgenda) => {
    if (e.origem === "google") toast.info("Evento do Google Agenda: edite pelo Google.");
    else { editar(e); setDiaSel(new Date(e.inicio)); setAba("form"); }
  };
  const editar = (e: EventoAgenda) =>
    setForm({
      id: e.id,
      titulo: e.titulo,
      descricao: e.descricao ?? "",
      contato: e.contato ?? "",
      inicio: localInput(new Date(e.inicio)),
      fim: localInput(new Date(e.fim)),
    });

  const titulo = mes.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  const fechar = () => { setDiaSel(null); setForm(null); };
  const tituloDia = diaSel?.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" }) ?? "";
  const listaDia = diaSel ? porDia.get(`${diaSel.getFullYear()}-${diaSel.getMonth()}-${diaSel.getDate()}`) ?? [] : [];

  const abas = diaSel ? (
    <div className="grid grid-cols-2 gap-1 border-b border-border p-2" role="tablist">
      <Button role="tab" aria-selected={aba === "eventos"} variant={aba === "eventos" ? "default" : "ghost"} size="sm"
        onClick={() => { setAba("eventos"); setForm(null); }}>Eventos do dia</Button>
      <Button role="tab" aria-selected={aba === "form"} variant={aba === "form" ? "default" : "ghost"} size="sm"
        onClick={() => { if (!form || form.id) novo(diaSel); else setAba("form"); }}>
        {form?.id ? "Editar evento" : "Criar evento"}
      </Button>
    </div>
  ) : null;

  const conteudo = aba === "eventos" ? (
    listaDia.length ? (
      <div className="space-y-2">
        {listaDia.map((e) => (
          <button key={e.id} type="button" onClick={() => clicarEvento(e)}
            className="block w-full rounded-md border border-border p-3 text-left transition-colors hover:bg-muted/40">
            <p className="text-xs font-medium text-primary">{hora(e.inicio)} – {hora(e.fim)}{e.origem === "google" ? " · Google" : ""}</p>
            <p className="mt-0.5 text-sm font-semibold">{e.titulo}</p>
            {e.contato ? <p className="text-xs text-muted-foreground">{e.contato}</p> : null}
            {e.descricao ? <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{e.descricao}</p> : null}
          </button>
        ))}
      </div>
    ) : (
      <p className="py-8 text-center text-sm text-muted-foreground">Nenhum evento neste dia.</p>
    )
  ) : form ? (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="ev-titulo">Título</Label>
        <Input id="ev-titulo" value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="ev-ini">Início</Label>
          <Input id="ev-ini" type="datetime-local" value={form.inicio} onChange={(e) => setForm({ ...form, inicio: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ev-fim">Fim</Label>
          <Input id="ev-fim" type="datetime-local" value={form.fim} onChange={(e) => setForm({ ...form, fim: e.target.value })} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ev-contato">Contato (opcional)</Label>
        <Input id="ev-contato" value={form.contato} onChange={(e) => setForm({ ...form, contato: e.target.value })} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ev-desc">Descrição (opcional)</Label>
        <Textarea id="ev-desc" rows={3} value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} />
      </div>
    </div>
  ) : null;

  const acoes = (
    <>
      {form?.id ? (
        <Button variant="outline" onClick={() => mExcluir.mutate(form.id!)} disabled={mExcluir.isPending}>
          <Trash2 className="h-4 w-4" /> Excluir
        </Button>
      ) : null}
      <Button onClick={() => form && mSalvar.mutate(form)} disabled={mSalvar.isPending}>
        {mSalvar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Salvar
      </Button>
    </>
  );

  return (
    <DashboardShell>
      <div className="flex h-full min-h-0 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold capitalize tracking-tight">{titulo}</h1>
            <p className="mt-1 text-sm text-muted-foreground">Reuniões e compromissos marcados no mês.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="icon" aria-label="Mês anterior" title="Mês anterior"
              onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() - 1, 1))}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="hidden min-w-32 text-center text-sm font-semibold capitalize sm:inline">
              {mes.toLocaleDateString("pt-BR", { month: "long" })}
            </span>
            <Button variant="outline" size="icon" aria-label="Próximo mês" title="Próximo mês"
              onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() + 1, 1))}>
              <ChevronRight className="h-4 w-4" />
            </Button>
            <Button variant="outline" onClick={() => setMes(new Date(hoje.getFullYear(), hoje.getMonth(), 1))}>
              Hoje, {hoje.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}
            </Button>
            <Button onClick={() => novo(hoje)}><Plus className="h-4 w-4" /> Novo evento</Button>
          </div>
        </div>

        {eventos.data?.aviso ? (
          <Alert><AlertDescription>{eventos.data.aviso}</AlertDescription></Alert>
        ) : null}

        <div className="flex min-h-0 flex-1 gap-4">
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-card">
          <div className="grid grid-cols-7 border-b border-border">
            {DIAS.map((d) => (
              <div key={d} className="px-2 py-2 text-center text-xs font-medium text-muted-foreground">{d}</div>
            ))}
          </div>
          <div className="grid flex-1 grid-cols-7 grid-rows-6">
            {dias.map((d) => {
              const lista = porDia.get(`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`) ?? [];
              const fora = d.getMonth() !== mes.getMonth();
              const ehHoje = mesmoDia(d, hoje);
              const passou = d < inicioHoje;
              const selecionado = diaSel ? mesmoDia(d, diaSel) : false;
              return (
                <div
                  key={d.toISOString()}
                  role="button"
                  tabIndex={0}
                  onClick={() => abrirDia(d)}
                  onKeyDown={(e) => e.key === "Enter" && abrirDia(d)}
                  className={`min-h-16 cursor-pointer border-b border-r border-border p-1 sm:min-h-24 sm:p-1.5 transition-colors hover:bg-muted/40 ${fora ? "bg-muted/70 text-muted-foreground/60" : ""} ${selecionado ? "ring-2 ring-inset ring-primary" : ""} ${ehHoje && lista.length ? "bg-warning/10" : ""}`}
                >
                  <div className="mb-1 flex flex-col items-center gap-1 sm:flex-row sm:justify-between">
                    <span className={`relative grid h-6 w-6 place-items-center rounded-full text-xs ${ehHoje ? "bg-primary font-semibold text-primary-foreground" : ""}`}>
                      {d.getDate()}
                      {passou ? <X aria-hidden className="pointer-events-none absolute inset-0 h-6 w-6 text-destructive" strokeWidth={2.5} /> : null}
                    </span>
                    {lista.length > 2 ? <span className="hidden text-[10px] text-muted-foreground sm:inline">+{lista.length - 2}</span> : null}
                    {lista.length ? (
                      <span className={`rounded-full px-1.5 text-xs font-semibold sm:hidden ${ehHoje ? "bg-warning/20 text-warning" : "bg-primary/15 text-primary"}`}>
                        {lista.length}<span className="sr-only"> eventos</span>
                      </span>
                    ) : null}
                  </div>
                  <div className="hidden space-y-1 sm:block">
                    {lista.slice(0, 2).map((e) => (
                      <button
                        key={e.id}
                        type="button"
                        onClick={(ev) => { ev.stopPropagation(); clicarEvento(e); }}
                        className={`block w-full truncate rounded px-1.5 py-0.5 text-left text-[11px] ${ehHoje ? "bg-warning/20 text-warning" : "bg-primary/15 text-primary"}`}
                        title={e.origem === "google" ? `${e.titulo} (Google)` : e.titulo}
                      >
                        {hora(e.inicio)} {e.titulo}{e.origem === "google" ? " · G" : ""}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {diaSel && !celular ? (
          <aside className="flex w-96 shrink-0 flex-col overflow-hidden rounded-lg border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border p-3">
              <p className="text-sm font-semibold capitalize">{tituloDia}</p>
              <Button variant="ghost" size="icon" aria-label="Fechar" title="Fechar" onClick={fechar}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            {abas}
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {conteudo}
              {aba === "form" ? <div className="mt-4 flex justify-end gap-2">{acoes}</div> : null}
            </div>
          </aside>
        ) : null}
        </div>
        {eventos.isPending ? <Loader2 className="mx-auto animate-spin text-muted-foreground" /> : null}
      </div>

      <Dialog open={celular && !!diaSel} onOpenChange={(aberto) => { if (!aberto) fechar(); }}>
        <DialogContent className="flex max-h-full flex-col gap-0 overflow-hidden p-0 [&>button]:hidden">
          <div className="flex items-center justify-between gap-2 border-b border-border p-3">
            <DialogTitle className="min-w-0 truncate text-base capitalize">{tituloDia}</DialogTitle>
            <Button variant="outline" size="icon" className="shrink-0" aria-label="Fechar" title="Fechar" onClick={fechar}>
              <X className="h-4 w-4" />
            </Button>
          </div>
          <DialogDescription className="sr-only">Eventos do dia e formulário para criar ou editar um evento.</DialogDescription>
          {abas}
          <div className="min-h-0 flex-1 overflow-y-auto p-3">{conteudo}</div>
          <div className="flex gap-2 border-t border-border p-3">
            <Button variant="outline" className="flex-1" onClick={fechar}>Fechar</Button>
            {aba === "form" ? acoes : null}
          </div>
        </DialogContent>
      </Dialog>
    </DashboardShell>
  );
}
