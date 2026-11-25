import { createFileRoute } from "@tanstack/react-router";
import { BadgeCheck, Heart, Users, UserPlus, Video, ExternalLink } from "lucide-react";
import { DashboardShell } from "@/components/dashboard/shell";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BarraConexaoTikTok } from "@/components/tiktok/conexao-tiktok";

export const Route = createFileRoute("/_authenticated/tiktok-perfil")({
  head: () => ({
    meta: [
      { title: "Perfil do TikTok — Omniasyn" },
      { name: "description", content: "Perfil, bio e estatísticas da sua conta do TikTok." },
      { property: "og:title", content: "Perfil do TikTok — Omniasyn" },
      { property: "og:description", content: "Veja perfil e estatísticas do TikTok no Omniasyn." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PerfilTikTok,
});

// Valores ilustrativos até a conta do TikTok ser conectada.
const ESTATS = [
  { nome: "Seguidores", valor: "8.412", icon: Users },
  { nome: "Seguindo", valor: "193", icon: UserPlus },
  { nome: "Curtidas", valor: "126.580", icon: Heart },
  { nome: "Vídeos", valor: "74", icon: Video },
];

function PerfilTikTok() {
  return (
    <DashboardShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Perfil do TikTok</h1>
            <p className="mt-1 text-sm text-muted-foreground">Informações do perfil e estatísticas da conta conectada.</p>
          </div>
          <Badge variant="secondary">Em breve</Badge>
        </div>

        <BarraConexaoTikTok
          escopos={[
            { id: "user.info.basic", uso: "Nome e foto do perfil." },
            { id: "user.info.profile", uso: "Link do perfil, bio e selo de verificado." },
            { id: "user.info.stats", uso: "Seguidores, seguindo, curtidas e número de vídeos." },
          ]}
        />

        <Card className="space-y-3 p-5">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-foreground">Omniasyn</h2>
            <BadgeCheck className="h-5 w-5 text-primary" aria-label="Conta verificada" />
          </div>
          <p className="text-sm text-muted-foreground">
            Atendimento com IA para WhatsApp, Instagram e telefone. Dicas de automação toda semana.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => window.open("https://www.tiktok.com/@omniasyn", "_blank")}>
              <ExternalLink className="h-4 w-4" /> Abrir perfil na web
            </Button>
            <Button variant="outline" size="sm" onClick={() => window.open("https://www.tiktok.com/@omniasyn", "_blank")}>
              <ExternalLink className="h-4 w-4" /> Abrir no app do TikTok
            </Button>
          </div>
        </Card>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {ESTATS.map((r) => (
            <Card key={r.nome} className="flex items-center gap-4 p-5">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/15 text-primary">
                <r.icon className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">{r.nome}</p>
                <p className="text-2xl font-bold text-foreground">{r.valor}</p>
              </div>
            </Card>
          ))}
        </div>
      </div>
    </DashboardShell>
  );
}
