import { createFileRoute } from "@tanstack/react-router";
import { Send } from "lucide-react";
import { DashboardShell } from "@/components/dashboard/shell";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BarraConexaoTikTok } from "@/components/tiktok/conexao-tiktok";

export const Route = createFileRoute("/_authenticated/tiktok-direct")({
  head: () => ({
    meta: [
      { title: "Direct do TikTok — Omniasyn" },
      { name: "description", content: "Mensagens diretas da sua conta do TikTok." },
      { property: "og:title", content: "Direct do TikTok — Omniasyn" },
      { property: "og:description", content: "Responda mensagens do TikTok no Omniasyn." },
    ],
  }),
  component: DirectTikTok,
});

// Conversas ilustrativas até a conta do TikTok ser conectada.
const CONVERSAS = [
  { id: "1", usuario: "@mariana.costa", ultima: "Oi! Vocês atendem aos sábados?", hora: "14:32" },
  { id: "2", usuario: "@joao.pedro", ultima: "Quero saber o valor do plano", hora: "13:10" },
  { id: "3", usuario: "@lojadabia", ultima: "Obrigada pelo retorno!", hora: "Ontem" },
];

const MENSAGENS = [
  { de: "cliente", texto: "Oi! Vocês atendem aos sábados?", hora: "14:30" },
  { de: "eu", texto: "Olá, Mariana! Atendemos sim, das 9h às 13h.", hora: "14:31" },
  { de: "cliente", texto: "Perfeito, obrigada!", hora: "14:32" },
];

function DirectTikTok() {
  return (
    <DashboardShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Direct do TikTok</h1>
            <p className="mt-1 text-sm text-muted-foreground">Receba e responda mensagens diretas da conta conectada.</p>
          </div>
          <Badge variant="secondary">Em breve</Badge>
        </div>

        <BarraConexaoTikTok
          escopos={[
            { id: "user.info.basic", uso: "Identificar a conta e os contatos das conversas." },
            { id: "im.direct_messages", uso: "Ler e enviar mensagens diretas da conta." },
          ]}
        />

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <Card className="p-2">
            {CONVERSAS.map((c, i) => (
              <div key={c.id} className={`rounded-md p-3 ${i === 0 ? "bg-muted" : ""}`}>
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate font-medium text-foreground">{c.usuario}</p>
                  <span className="shrink-0 text-xs text-muted-foreground">{c.hora}</span>
                </div>
                <p className="truncate text-sm text-muted-foreground">{c.ultima}</p>
              </div>
            ))}
          </Card>

          <Card className="flex flex-col p-4">
            <p className="border-b border-border pb-3 font-medium text-foreground">@mariana.costa</p>
            <div className="flex-1 space-y-3 py-4">
              {MENSAGENS.map((m, i) => (
                <div key={i} className={`flex ${m.de === "eu" ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[75%] rounded-lg px-3 py-2 text-sm ${m.de === "eu" ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"}`}>
                    {m.texto}
                    <span className="ml-2 text-xs opacity-70">{m.hora}</span>
                  </div>
                </div>
              ))}
            </div>
            <form className="flex gap-2 border-t border-border pt-3" onSubmit={(e) => e.preventDefault()}>
              <label htmlFor="tiktok-msg" className="sr-only">Mensagem</label>
              <Input id="tiktok-msg" placeholder="Escreva uma mensagem" />
              <Button type="submit" aria-label="Enviar mensagem"><Send className="h-4 w-4" /></Button>
            </form>
          </Card>
        </div>
      </div>
    </DashboardShell>
  );
}
